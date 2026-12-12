<?php

namespace App\Console\Commands;

use App\Models\Setting;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Schema;

class AppPreflightCommand extends Command
{
    protected $signature = 'app:preflight';

    protected $description = 'Periksa kesiapan konfigurasi keamanan sebelum deploy ke staging/production.';

    public function handle(): int
    {
        $failures = [];

        // 1. APP_DEBUG=true di lingkungan non-local
        $isLocal = app()->environment('local');
        if (!$isLocal && (bool) config('app.debug', false) === true) {
            $failures[] = 'APP_DEBUG bernilai true di lingkungan non-local (' . app()->environment() . ').';
        }

        // 2. MAIL_MAILER tidak boleh log/array
        $mailer = strtolower((string) config('mail.default', 'log'));
        if (in_array($mailer, ['log', 'array'], true)) {
            $failures[] = "MAIL_MAILER masih menggunakan '{$mailer}'. Gunakan driver SMTP/email nyata untuk mengirim OTP.";
        }

        // 3. Key Midtrans (config atau global settings) tidak boleh kosong
        $midtransKey = trim((string) config('midtrans.server_key', ''));
        if ($midtransKey === '' && Schema::hasTable('settings')) {
            $midtransKey = trim((string) (Setting::withoutGlobalScopes()
                ->whereNull('store_id')
                ->where('key', 'midtrans_server_key')
                ->value('value') ?? ''));
        }
        if ($midtransKey === '') {
            $failures[] = 'MIDTRANS_SERVER_KEY kosong (baik di config/midtrans maupun pengaturan global).';
        }

        // 4. CORS tidak boleh berisi localhost / 127.0.0.1 saat APP_URL menggunakan https
        $appUrl = strtolower(trim((string) config('app.url', '')));
        $corsOrigins = (array) config('cors.allowed_origins', []);
        if (str_starts_with($appUrl, 'https://')) {
            foreach ($corsOrigins as $origin) {
                $o = strtolower(trim((string) $origin));
                if ($o === '*' || str_contains($o, 'localhost') || str_contains($o, '127.0.0.1')) {
                    $failures[] = "CORS_ALLOWED_ORIGINS memuat origin tidak aman ('{$origin}') saat APP_URL menggunakan HTTPS ({$appUrl}).";
                    break;
                }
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
