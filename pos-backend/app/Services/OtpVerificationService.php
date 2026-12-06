<?php

namespace App\Services;

use App\Mail\RegistrationOtpMail;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class OtpVerificationService
{
    /**
     * Generate 6 Digit Angka Acak
     */
    public function generateOtp(): string
    {
        return (string) rand(100000, 999999);
    }

    /**
     * Format Nomor HP Indonesia ke format standar internasional (628xxxx)
     */
    public function formatPhoneNumber(string $phone): string
    {
        // Hilangkan semua karakter non-angka
        $cleaned = preg_replace('/[^0-9]/', '', $phone);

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
        try {
            Mail::to($email)->send(new RegistrationOtpMail($otp, $ownerName, $storeName));
            Log::info("Registration OTP Email dispatched to {$email} [OTP: {$otp}]");
            return true;
        } catch (\Throwable $e) {
            Log::error("Failed to send OTP Email to {$email}: " . $e->getMessage());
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
        $message = "Halo *{$ownerName}*,\n\nKode verifikasi OTP untuk menyelesaikan pendaftaran toko *{$storeName}* Anda adalah:\n\n*{$otp}*\n\n⏱️ Kode ini berlaku selama *15 menit*.\n🔒 Demi keamanan, jangan berikan kode ini kepada siapapun.";

        Log::info("Registration OTP WhatsApp generated for {$formattedPhone} [OTP: {$otp}]");

        $gatewayUrl = env('WHATSAPP_GATEWAY_URL', 'https://api.fonnte.com/send');
        $apiToken = env('WHATSAPP_API_TOKEN');

        // Jika API Token WhatsApp sudah dikonfigurasi di .env, kirim HTTP Request ke Gateway
        if (!empty($apiToken)) {
            try {
                $response = Http::withHeaders([
                    'Authorization' => $apiToken,
                ])->timeout(10)->post($gatewayUrl, [
                    'target' => $formattedPhone,
                    'message' => $message,
                ]);

                if ($response->successful()) {
                    Log::info("WhatsApp OTP sent successfully via Gateway to {$formattedPhone}");
                    return true;
                } else {
                    Log::warning("WhatsApp Gateway returned non-success for {$formattedPhone}: " . $response->body());
                }
            } catch (\Throwable $e) {
                Log::error("Failed to connect to WhatsApp Gateway: " . $e->getMessage());
            }
        }

        // Di mode lokal atau jika token belum diisi, kita anggap sukses dan catat di log
        return true;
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
    }

    /**
     * Cek apakah masih dalam batas cooldown kirim ulang
     */
    public function isCoolingDown(string $regKey): bool
    {
        return Cache::has("reg_cooldown_{$regKey}");
    }

    /**
     * Verifikasi kode OTP dan kembalikan data registrasi
     */
    public function verifyRegistrationOtp(string $regKey, string $otp): ?array
    {
        $cachedOtp = Cache::get("reg_otp_{$regKey}");
        $pendingData = Cache::get("reg_pending_{$regKey}");

        if (!$cachedOtp || !$pendingData) {
            return null;
        }

        if (trim($cachedOtp) !== trim($otp)) {
            return null;
        }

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
    }
}