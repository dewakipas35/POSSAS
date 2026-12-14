<?php

namespace App\Console\Commands;

use App\Models\Setting;
use App\Support\DatabaseVersionChecker;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Schema;

class AppPreflightCommand extends Command
{
    protected $signature = 'app:preflight';

    protected $description = 'Periksa kesiapan konfigurasi keamanan sebelum deploy ke staging/production.';

    public function handle(DatabaseVersionChecker $dbVersionChecker): int
    {
        $failures = [];
        $warnings = [];

        $env = (string) app()->environment();
        $isLocal = app()->environment('local');
        $isProduction = app()->environment('production');
        $isTesting = app()->environment('testing');

        // 1. APP_KEY wajib terisi
        if (trim((string) config('app.key', '')) === '') {
            $failures[] = 'APP_KEY kosong. Jalankan `php artisan key:generate` sebelum deploy.';
        }

        // 2. APP_ENV tidak boleh local saat preflight deploy
        if ($isLocal) {
            $failures[] = "APP_ENV masih bernilai 'local'. Ubah ke 'staging' atau 'production' sebelum deploy.";
        }

        // 3. APP_DEBUG=true di lingkungan non-local
        if (!$isLocal && (bool) config('app.debug', false) === true) {
            $failures[] = "APP_DEBUG bernilai true di lingkungan non-local ({$env}).";
        }

        // 4. MAIL_MAILER tidak boleh log/array
        $mailer = strtolower((string) config('mail.default', 'log'));
        if (in_array($mailer, ['log', 'array'], true)) {
            $failures[] = "MAIL_MAILER masih menggunakan '{$mailer}'. Gunakan driver SMTP/email nyata untuk mengirim OTP.";
        }

        // 5. CACHE_STORE tidak boleh null/array di staging/production (atomic lock & rate limiter butuh store persisten)
        $cacheStore = strtolower((string) config('cache.default', 'database'));
        if ($cacheStore === 'null' || ($cacheStore === 'array' && !$isTesting)) {
            $failures[] = "CACHE_STORE menggunakan '{$cacheStore}' yang tidak persisten. Gunakan 'redis' atau 'database' agar atomic lock OTP & rate limiter bekerja.";
        } elseif ($cacheStore === 'file') {
            $warnings[] = "CACHE_STORE menggunakan 'file'. Untuk multi-worker/container, gunakan 'redis' atau 'database'.";
        }

        // 6. SANCTUM_TOKEN_EXPIRATION wajib bounded (tidak boleh null/tak terbatas)
        $sanctumExpiration = config('sanctum.expiration');
        if ($sanctumExpiration === null || !is_numeric($sanctumExpiration) || (int) $sanctumExpiration <= 0 || (int) $sanctumExpiration > 43200) {
            $failures[] = 'SANCTUM_TOKEN_EXPIRATION tidak valid atau tak terbatas (harus 1..43200 menit, mis. 1440 = 24 jam).';
        }

        // 7. TRUSTED_PROXIES tidak boleh wildcard '*' atau '**' (rentan spoofing X-Forwarded-For / bypass rate limit)
        $trustedProxies = config('trustedproxy.proxies');
        $hasWildcardProxy = ($trustedProxies === '*' || $trustedProxies === '**')
            || (is_array($trustedProxies) && (in_array('*', $trustedProxies, true) || in_array('**', $trustedProxies, true)));
        if ($hasWildcardProxy) {
            $failures[] = "TRUSTED_PROXIES tidak boleh menggunakan wildcard ('*'/'**'). Daftar IP/CIDR reverse proxy secara eksplisit.";
        }

        // Ambil pengaturan Midtrans global (store_id IS NULL) terlebih dahulu sesuai urutan prioritas runtime MidtransService & MidtransIrisService
        $globalMidtransSettings = collect();
        if (Schema::hasTable('settings')) {
            $globalMidtransSettings = Setting::withoutGlobalScopes()
                ->whereNull('store_id')
                ->whereIn('key', [
                    'midtrans_server_key',
                    'midtrans_iris_api_key',
                    'midtrans_is_production',
                ])
                ->pluck('value', 'key');
        }

        $dbIsProd = $globalMidtransSettings->get('midtrans_is_production');
        $midtransIsProd = ($dbIsProd !== null && trim((string) $dbIsProd) !== '')
            ? filter_var($dbIsProd, FILTER_VALIDATE_BOOLEAN)
            : (bool) config('midtrans.is_production', false);

        // 8. Key Midtrans (pengaturan global DB terlebih dahulu, fallback ke config) tidak boleh kosong; di production tidak boleh key sandbox/test
        $dbMidtransKey = trim((string) ($globalMidtransSettings->get('midtrans_server_key') ?? ''));
        $midtransKey = $dbMidtransKey !== ''
            ? $dbMidtransKey
            : trim((string) config('midtrans.server_key', ''));

        if ($midtransKey === '') {
            $failures[] = 'MIDTRANS_SERVER_KEY kosong (baik di pengaturan global maupun config/midtrans).';
        } elseif (($isProduction || $midtransIsProd) && (
            str_contains($midtransKey, 'SB-Mid-server')
            || str_contains(strtoupper($midtransKey), 'TEST')
            || str_contains(strtoupper($midtransKey), 'DEMO')
        )) {
            $failures[] = 'MIDTRANS_SERVER_KEY masih menggunakan key Sandbox/Test/Demo pada mode production.';
        }

        // 9. Key Midtrans IRIS (pengaturan global DB terlebih dahulu, fallback ke config) — wajib terisi & non-test pada mode production
        $dbIrisKey = trim((string) ($globalMidtransSettings->get('midtrans_iris_api_key') ?? ''));
        $irisKey = $dbIrisKey !== ''
            ? $dbIrisKey
            : trim((string) config('midtrans.iris_api_key', ''));

        if ($irisKey === '') {
            if ($isProduction || $midtransIsProd) {
                $failures[] = 'MIDTRANS_IRIS_API_KEY kosong pada mode production (diperlukan untuk pencairan dana IRIS).';
            } else {
                $warnings[] = 'MIDTRANS_IRIS_API_KEY belum diisi (pencairan IRIS otomatis akan masuk mode simulasi/manual).';
            }
        } elseif (($isProduction || $midtransIsProd) && (
            str_contains(strtoupper($irisKey), 'TEST')
            || str_contains(strtoupper($irisKey), 'DEMO')
        )) {
            $failures[] = 'MIDTRANS_IRIS_API_KEY masih menggunakan key Test/Demo pada mode production.';
        }

        // 10. CORS wajib diisi & tidak boleh memuat wildcard / localhost / loopback di luar environment local
        $corsOrigins = array_values(array_filter(array_map(
            fn ($origin) => strtolower(trim((string) $origin)),
            (array) config('cors.allowed_origins', [])
        )));
        if (!$isLocal) {
            if (empty($corsOrigins)) {
                $failures[] = 'CORS_ALLOWED_ORIGINS kosong di lingkungan non-local.';
            } else {
                foreach ($corsOrigins as $o) {
                    if (
                        $o === '*'
                        || str_contains($o, 'localhost')
                        || str_contains($o, '127.0.0.1')
                        || str_contains($o, '::1')
                        || str_contains($o, '0.0.0.0')
                    ) {
                        $failures[] = "CORS_ALLOWED_ORIGINS memuat origin tidak aman ('{$o}') di lingkungan {$env}.";
                        break;
                    }
                }
            }
        }

        // 11. Reverb app secret tidak boleh kosong/default bila driver broadcasting adalah reverb
        if (strtolower((string) config('broadcasting.default', 'log')) === 'reverb') {
            $reverbSecret = trim((string) config('reverb.apps.apps.0.secret', ''));
            $isWeakReverbSecret = $reverbSecret === '' || in_array(strtolower($reverbSecret), [
                'possas-reverb-secret',
                'reverb-secret',
                'secret',
                'changeme',
            ], true);
            if ($isWeakReverbSecret) {
                if ($isProduction) {
                    $failures[] = 'REVERB_APP_SECRET masih kosong atau menggunakan nilai default yang lemah di production.';
                } else {
                    $warnings[] = 'REVERB_APP_SECRET masih kosong atau menggunakan nilai default; ganti sebelum production.';
                }
            }
        }

        // 12. Versi server database via SELECT VERSION() (hanya mysql/mariadb; lewati sqlite/testing)
        $dbDriver = $dbVersionChecker->getDriverName();
        if (!$isTesting && in_array($dbDriver, ['mysql', 'mariadb'], true)) {
            $allowOldDb = (bool) config('app.preflight_allow_old_db', false);

            try {
                $rawVersion = $dbVersionChecker->getServerVersion();
            } catch (\Throwable $e) {
                $rawVersion = null;
                $failures[] = 'Gagal memeriksa versi server database melalui SELECT VERSION(): ' . $e->getMessage();
            }

            if ($rawVersion !== null) {
                $eval = $dbVersionChecker->evaluate($rawVersion);
                if (!$eval['supported']) {
                    $detectedDisplay = $eval['detected_version'] !== null
                        ? "{$eval['engine']} {$eval['detected_version']} (raw: {$eval['raw_version']})"
                        : $eval['raw_version'];
                    $versionMsg = "Versi server database terlalu lama: terdeteksi {$detectedDisplay}, minimum yang didukung adalah {$eval['engine']} {$eval['minimum_version']} (MySQL >= 8.0 atau MariaDB >= 10.6).";

                    if ($allowOldDb) {
                        $warnings[] = "PREFLIGHT_ALLOW_OLD_DB=true aktif (khusus dev) — {$versionMsg}";
                    } else {
                        $failures[] = "{$versionMsg} Upgrade server database atau set PREFLIGHT_ALLOW_OLD_DB=true khusus lingkungan dev.";
                    }
                }
            } elseif (empty($failures) || !str_contains((string) end($failures), 'SELECT VERSION()')) {
                $failures[] = 'Gagal membaca versi server database dari SELECT VERSION() (hasil kosong).';
            }
        }

        if (!empty($warnings)) {
            $this->warn('Peringatan Preflight:');
            foreach ($warnings as $i => $msg) {
                $num = $i + 1;
                $this->line("  [WARN {$num}] {$msg}");
            }
        }

        if (!empty($failures)) {
            $this->error('Preflight GAGAL! Temuan konfigurasi tidak aman:');
            foreach ($failures as $i => $msg) {
                $num = $i + 1;
                $this->line("  {$num}. {$msg}");
            }
            return self::FAILURE;
        }

        $this->info('Preflight LULUS! Seluruh pemeriksaan keamanan konfigurasi terpenuhi.');
        return self::SUCCESS;
    }
}
