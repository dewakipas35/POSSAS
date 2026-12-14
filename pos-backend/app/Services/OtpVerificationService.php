<?php

namespace App\Services;

use App\Mail\RegistrationOtpMail;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class OtpVerificationService
{
    public const MAX_OTP_ATTEMPTS = 5;

    /**
     * Generate 6 Digit Angka Acak (cryptographically secure)
     */
    public function generateOtp(): string
    {
        return (string) random_int(100000, 999999);
    }

    /**
     * Format Nomor HP Indonesia ke format standar internasional (628xxxx)
     */
    public function formatPhoneNumber(string $phone): string
    {
        // Hilangkan semua karakter non-angka
        $cleaned = preg_replace('/[^0-9]/', '', $phone);

        // Normalisasi typo umum seperti '+620812...' -> '62812...'
        if (str_starts_with($cleaned, '620')) {
            return '62' . ltrim(substr($cleaned, 2), '0');
        }

        if (str_starts_with($cleaned, '0')) {
            return '62' . substr($cleaned, 1);
        }

        if (str_starts_with($cleaned, '8')) {
            return '62' . $cleaned;
        }

        return $cleaned;
    }

    /**
     * Sensor nomor HP / email untuk keamanan tampilan pengguna
     */
    public function maskTarget(string $target, string $method): string
    {
        if ($method === 'email') {
            $parts = explode('@', $target);
            if (count($parts) === 2) {
                $name = $parts[0];
                $domain = $parts[1];
                $visible = substr($name, 0, min(2, strlen($name)));
                return $visible . '***@' . $domain;
            }
            return $target;
        }

        // WhatsApp / Phone
        $len = strlen($target);
        if ($len > 7) {
            return substr($target, 0, 4) . '****' . substr($target, -3);
        }

        return $target;
    }

    /**
     * Kirim Kode OTP via Email
     */
    public function sendEmailOtp(string $email, string $otp, string $ownerName, string $storeName): bool
    {
        $maskedEmail = $this->maskTarget($email, 'email');
        $defaultMailer = strtolower((string) config('mail.default', 'log'));
        if (!app()->environment(['local', 'testing']) && in_array($defaultMailer, ['log', 'array'], true)) {
            Log::warning("Registration OTP Email tidak terkirim ke {$maskedEmail}: MAIL_MAILER masih menggunakan '{$defaultMailer}' di lingkungan non-local.");
            return false;
        }

        try {
            Mail::to($email)->send(new RegistrationOtpMail($otp, $ownerName, $storeName));
            Log::info("Registration OTP Email dispatched to {$maskedEmail}");
            return true;
        } catch (\Throwable $e) {
            Log::error("Failed to send OTP Email to {$maskedEmail}: " . $e->getMessage());
            // Tetap return true di local agar flow registrasi tidak terhenti jika SMTP belum diset
            return app()->environment('local');
        }
    }

    /**
     * Kirim Kode OTP via WhatsApp Gateway
     */
    public function sendWhatsAppOtp(string $phone, string $otp, string $ownerName, string $storeName): bool
    {
        $formattedPhone = $this->formatPhoneNumber($phone);
        $maskedPhone = $this->maskTarget($formattedPhone, 'whatsapp');
        $message = "Halo *{$ownerName}*,\n\nKode verifikasi OTP untuk menyelesaikan pendaftaran toko *{$storeName}* Anda adalah:\n\n*{$otp}*\n\n⏱️ Kode ini berlaku selama *15 menit*.\n🔒 Demi keamanan, jangan berikan kode ini kepada siapapun.";

        Log::info("Registration OTP WhatsApp generated for {$maskedPhone}");

        $gatewayUrl = (string) config('services.whatsapp.gateway_url', 'https://api.fonnte.com/send');
        $apiToken = config('services.whatsapp.api_token');

        // Jika API Token WhatsApp sudah dikonfigurasi, kirim HTTP Request ke Gateway
        if (!empty($apiToken)) {
            try {
                $response = Http::withHeaders([
                    'Authorization' => $apiToken,
                ])->timeout(10)->post($gatewayUrl, [
                    'target' => $formattedPhone,
                    'message' => $message,
                ]);

                if (!$response->successful()) {
                    Log::warning("WhatsApp Gateway returned non-success ({$response->status()}) for {$maskedPhone}");
                    return false;
                }

                $body = $response->json();
                if (is_array($body) && array_key_exists('status', $body) && $body['status'] === false) {
                    Log::warning("WhatsApp Gateway rejected OTP for {$maskedPhone}: " . ($body['reason'] ?? 'unknown error'));
                    return false;
                }

                Log::info("WhatsApp OTP sent successfully via Gateway to {$maskedPhone}");
                return true;
            } catch (\Throwable $e) {
                Log::error("Failed to connect to WhatsApp Gateway for {$maskedPhone}: " . $e->getMessage());
                return false;
            }
        }

        // Di mode lokal/testing jika token belum diisi, anggap sukses agar pengembangan tidak terhambat
        if (app()->environment(['local', 'testing'])) {
            return true;
        }

        Log::warning("WhatsApp API token is not configured; cannot send OTP to {$maskedPhone}");
        return false;
    }

    /**
     * Kirim Kode OTP ke kontak pengguna (Email atau WhatsApp) untuk keperluan umum
     * seperti reset password atau perubahan kontak Superadmin.
     */
    public function sendOtpToContact(
        string $contact,
        string $otp,
        string $purpose = 'verifikasi akun',
        ?string $recipientName = null,
        int $expiryMinutes = 15
    ): bool {
        $contact = trim($contact);
        if ($contact === '') {
            return false;
        }

        $greetingName = !empty($recipientName) ? $recipientName : 'Pengguna';

        if (filter_var($contact, FILTER_VALIDATE_EMAIL)) {
            $maskedEmail = $this->maskTarget($contact, 'email');
            $defaultMailer = strtolower((string) config('mail.default', 'log'));
            if (!app()->environment(['local', 'testing']) && in_array($defaultMailer, ['log', 'array'], true)) {
                Log::warning("OTP Email ({$purpose}) tidak terkirim ke {$maskedEmail}: MAIL_MAILER masih menggunakan '{$defaultMailer}' di lingkungan non-local.");
                return false;
            }

            $subject = "Kode OTP {$purpose} - POS System";
            $body = "Halo {$greetingName},\n\n"
                . "Kode verifikasi OTP Anda untuk {$purpose} adalah: {$otp}\n\n"
                . "Kode ini berlaku selama {$expiryMinutes} menit.\n"
                . "Demi keamanan, jangan berikan kode ini kepada siapapun.";

            try {
                Mail::raw($body, function ($message) use ($contact, $subject) {
                    $message->to($contact)->subject($subject);
                });
                Log::info("OTP Email ({$purpose}) dispatched to {$maskedEmail}");
                if (app()->environment('local')) {
                    Log::debug("[LOCAL DEV] OTP ({$purpose}) for {$maskedEmail}: {$otp}");
                }
                return true;
            } catch (\Throwable $e) {
                Log::error("Failed to send OTP Email ({$purpose}) to {$maskedEmail}: " . $e->getMessage());
                if (app()->environment('local')) {
                    Log::debug("[LOCAL DEV] OTP ({$purpose}) for {$maskedEmail}: {$otp}");
                }
                return app()->environment(['local', 'testing']);
            }
        }

        $formattedPhone = $this->formatPhoneNumber($contact);
        $maskedPhone = $this->maskTarget($formattedPhone, 'whatsapp');
        $message = "Halo *{$greetingName}*,\n\n"
            . "Kode verifikasi OTP untuk *{$purpose}* Anda adalah:\n\n"
            . "*{$otp}*\n\n"
            . "⏱️ Kode ini berlaku selama *{$expiryMinutes} menit*.\n"
            . "🔒 Demi keamanan, jangan berikan kode ini kepada siapapun.";

        Log::info("OTP WhatsApp ({$purpose}) generated for {$maskedPhone}");
        if (app()->environment('local')) {
            Log::debug("[LOCAL DEV] OTP ({$purpose}) for {$maskedPhone}: {$otp}");
        }

        $gatewayUrl = (string) config('services.whatsapp.gateway_url', 'https://api.fonnte.com/send');
        $apiToken = config('services.whatsapp.api_token');

        if (!empty($apiToken)) {
            try {
                $response = Http::withHeaders([
                    'Authorization' => $apiToken,
                ])->timeout(10)->post($gatewayUrl, [
                    'target' => $formattedPhone,
                    'message' => $message,
                ]);

                if (!$response->successful()) {
                    Log::warning("WhatsApp Gateway returned non-success ({$response->status()}) for {$maskedPhone}");
                    return false;
                }

                $body = $response->json();
                if (is_array($body) && array_key_exists('status', $body) && $body['status'] === false) {
                    Log::warning("WhatsApp Gateway rejected OTP ({$purpose}) for {$maskedPhone}: " . ($body['reason'] ?? 'unknown error'));
                    return false;
                }

                Log::info("WhatsApp OTP ({$purpose}) sent successfully via Gateway to {$maskedPhone}");
                return true;
            } catch (\Throwable $e) {
                Log::error("Failed to connect to WhatsApp Gateway ({$purpose}) for {$maskedPhone}: " . $e->getMessage());
                return false;
            }
        }

        if (app()->environment(['local', 'testing'])) {
            return true;
        }

        Log::warning("WhatsApp API token is not configured; cannot send OTP ({$purpose}) to {$maskedPhone}");
        return false;
    }

    /**
     * Simpan data registrasi pending dan OTP ke Cache
     */
    public function storePendingRegistration(string $regKey, array $data, string $otp, string $method): void
    {
        Cache::put("reg_pending_{$regKey}", $data, 900); // 15 menit
        Cache::put("reg_otp_{$regKey}", $otp, 900);
        Cache::put("reg_method_{$regKey}", $method, 900);
        Cache::put("reg_cooldown_{$regKey}", true, 60); // Cooldown kirim ulang 60 detik
        Cache::forget("reg_otp_attempts_{$regKey}");
    }

    /**
     * Cek apakah masih dalam batas cooldown kirim ulang
     */
    public function isCoolingDown(string $regKey): bool
    {
        return Cache::has("reg_cooldown_{$regKey}");
    }

    /**
     * Kunci lock cache untuk verifikasi & konsumsi OTP registrasi per registration_key.
     */
    public function registrationLockKey(string $regKey): string
    {
        return 'otp_lock_reg_' . sha1($regKey);
    }

    /**
     * Jalankan callback verifikasi + pembuatan toko dalam satu lock per registration_key
     * agar OTP registrasi benar-benar sekali pakai dan bebas race condition.
     */
    public function withRegistrationLock(string $regKey, callable $callback, int $seconds = 15): mixed
    {
        $lockTtl = max(25, $seconds + 10);

        return Cache::lock($this->registrationLockKey($regKey), $lockTtl)
            ->betweenBlockedAttemptsSleepFor(50)
            ->block($seconds, $callback);
    }

    /**
     * Cek apakah percobaan OTP untuk registration key ini sudah mencapai batas maksimum
     */
    public function hasExceededOtpAttempts(string $regKey): bool
    {
        return (int) Cache::get("reg_otp_attempts_{$regKey}", 0) >= self::MAX_OTP_ATTEMPTS;
    }

    /**
     * Verifikasi kode OTP registrasi dengan lock per registration_key.
     */
    public function verifyRegistrationOtp(string $regKey, string $otp): ?array
    {
        return $this->withRegistrationLock($regKey, fn () => $this->verifyRegistrationOtpInLock($regKey, $otp), 10);
    }

    /**
     * Verifikasi kode OTP registrasi (dipanggil saat pemanggil SUDAH memegang registrationLock).
     * Counter dinaikkan secara atomik (Cache::add + Cache::increment) SEBELUM perbandingan hash_equals().
     */
    public function verifyRegistrationOtpInLock(string $regKey, string $otp): ?array
    {
        $attemptsKey = "reg_otp_attempts_{$regKey}";

        if ((int) Cache::get($attemptsKey, 0) >= self::MAX_OTP_ATTEMPTS) {
            Cache::forget("reg_otp_{$regKey}");
            return null;
        }

        $cachedOtp = Cache::get("reg_otp_{$regKey}");
        $pendingData = Cache::get("reg_pending_{$regKey}");

        if (!$cachedOtp || !$pendingData) {
            return null;
        }

        // Naikkan counter secara atomik SEBELUM membandingkan OTP
        Cache::add($attemptsKey, 0, 900);
        $attempts = Cache::increment($attemptsKey);
        if ($attempts === false) {
            Cache::put($attemptsKey, 1, 900);
            $attempts = 1;
        }
        $attempts = (int) $attempts;

        if ($attempts > self::MAX_OTP_ATTEMPTS) {
            Cache::forget("reg_otp_{$regKey}");
            return null;
        }

        if (!hash_equals(trim((string) $cachedOtp), trim($otp))) {
            if ($attempts >= self::MAX_OTP_ATTEMPTS) {
                Cache::forget("reg_otp_{$regKey}");
            }
            return null;
        }

        Cache::forget($attemptsKey);

        return $pendingData;
    }

    /**
     * Bersihkan cache registrasi setelah berhasil
     */
    public function clearPendingRegistration(string $regKey): void
    {
        Cache::forget("reg_pending_{$regKey}");
        Cache::forget("reg_otp_{$regKey}");
        Cache::forget("reg_method_{$regKey}");
        Cache::forget("reg_cooldown_{$regKey}");
        Cache::forget("reg_otp_attempts_{$regKey}");
        Cache::forget("reg_resend_count_{$regKey}");
    }
}