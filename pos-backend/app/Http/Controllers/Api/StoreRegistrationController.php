<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Models\User;
use App\Services\OtpVerificationService;
use App\Services\StoreInitializerService;
use App\Support\PasswordPolicy;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class StoreRegistrationController extends Controller
{
    private const MAX_RESEND_COUNT = 3;
    private const MAX_OTP_REQUESTS_PER_CONTACT = 3;

    /**
     * Cek Ketersediaan Email & Nomor HP (Dipanggil dari Langkah 1 sebelum ke Langkah 2)
     */
    public function checkAvailability(Request $request, OtpVerificationService $otpService)
    {
        $validated = $request->validate([
            'email' => 'required|email|max:255|unique:users,email',
            'phone' => [
                'bail',
                'required',
                'string',
                'max:25',
                function ($attribute, $value, $fail) use ($otpService) {
                    if (!is_string($value)) {
                        return;
                    }
                    $cleaned = preg_replace('/[^0-9]/', '', $value);
                    if (strlen($cleaned) < 8 || strlen($cleaned) > 15) {
                        $fail('Nomor WhatsApp / HP harus terdiri dari 8 hingga 15 digit angka.');
                        return;
                    }
                    $formatted = $otpService->formatPhoneNumber($value);
                    $local = str_starts_with($formatted, '62') ? ('0' . substr($formatted, 2)) : $formatted;

                    $exists = User::withoutGlobalScopes()
                        ->where(function ($q) use ($value, $cleaned, $formatted, $local) {
                            $q->where('phone', $value)
                              ->orWhere('phone', $cleaned)
                              ->orWhere('phone', $formatted)
                              ->orWhere('phone', $local);
                        })
                        ->exists();

                    if ($exists) {
                        $fail('Nomor WhatsApp / HP ini sudah terdaftar. Silakan gunakan nomor lain atau login.');
                    }
                },
            ],
        ], [
            'email.unique' => 'Email ini sudah terdaftar. Silakan gunakan email lain atau login.',
        ]);

        return response()->json(['valid' => true, 'message' => 'Email dan nomor WhatsApp tersedia.']);
    }

    /**
     * Langkah 1: Validasi Formulir dan Kirim Kode OTP (Email atau WhatsApp)
     */
    public function requestOtp(Request $request, OtpVerificationService $otpService)
    {
        $ownerMinPassword = PasswordPolicy::minLengthFor(['Superadmin']);

        $validated = $request->validate([
            'store_name' => 'required|string|max:100',
            'store_address' => 'nullable|string|max:255',
            'owner_name' => 'required|string|max:100',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => ['required', 'string', "min:{$ownerMinPassword}", 'max:128'],
            'phone' => [
                'bail',
                'required',
                'string',
                'max:25',
                function ($attribute, $value, $fail) use ($otpService) {
                    if (!is_string($value)) {
                        return;
                    }
                    $cleaned = preg_replace('/[^0-9]/', '', $value);
                    if (strlen($cleaned) < 8 || strlen($cleaned) > 15) {
                        $fail('Nomor WhatsApp / HP harus terdiri dari 8 hingga 15 digit angka.');
                        return;
                    }
                    $formatted = $otpService->formatPhoneNumber($value);
                    $local = str_starts_with($formatted, '62') ? ('0' . substr($formatted, 2)) : $formatted;

                    $exists = User::withoutGlobalScopes()
                        ->where(function ($q) use ($value, $cleaned, $formatted, $local) {
                            $q->where('phone', $value)
                              ->orWhere('phone', $cleaned)
                              ->orWhere('phone', $formatted)
                              ->orWhere('phone', $local);
                        })
                        ->exists();

                    if ($exists) {
                        $fail('Nomor WhatsApp / HP ini sudah terdaftar. Silakan gunakan nomor lain atau login.');
                    }
                },
            ],
            'verification_method' => 'required|in:email,whatsapp',
            'payout_bank_name' => [
                'bail',
                'nullable',
                'string',
                'max:50',
                function ($attribute, $value, $fail) {
                    if (!is_string($value) || trim($value) === '') {
                        return;
                    }
                    if (\App\Services\MidtransIrisService::resolveBankCode($value) === null) {
                        $fail('Nama bank pencairan tidak dikenal atau belum didukung oleh Midtrans IRIS.');
                    }
                },
            ],
            'payout_account_number' => ['nullable', 'string', 'min:5', 'max:30', 'regex:/^[0-9]+$/'],
            'payout_account_holder' => 'nullable|string|max:100',
        ], [
            'email.unique' => 'Email ini sudah terdaftar. Silakan gunakan email lain atau login.',
            'password.min' => "Kata sandi minimal terdiri dari {$ownerMinPassword} karakter.",
            'verification_method.in' => 'Metode verifikasi harus berupa email atau whatsapp.',
        ]);

        // Batas permintaan OTP atomik per kontak (maks 3 kali per 15 menit per email/nomor HP)
        $normalizedEmail = strtolower(trim($validated['email']));
        $normalizedPhone = $otpService->formatPhoneNumber($validated['phone']);
        $emailRateKey = 'reg_otp_req_email_' . sha1($normalizedEmail);
        $phoneRateKey = 'reg_otp_req_phone_' . sha1($normalizedPhone);
        $contactLockKey = 'otp_lock_reg_req_' . sha1($normalizedEmail . '|' . $normalizedPhone);

        $rateExceeded = Cache::lock($contactLockKey, 25)
            ->betweenBlockedAttemptsSleepFor(50)
            ->block(10, function () use ($emailRateKey, $phoneRateKey) {
                $emailCount = (int) Cache::get($emailRateKey, 0);
                $phoneCount = (int) Cache::get($phoneRateKey, 0);

                if ($emailCount >= self::MAX_OTP_REQUESTS_PER_CONTACT || $phoneCount >= self::MAX_OTP_REQUESTS_PER_CONTACT) {
                    return true;
                }

                Cache::add($emailRateKey, 0, 900);
                $newEmail = Cache::increment($emailRateKey);
                if ($newEmail === false) {
                    Cache::put($emailRateKey, $emailCount + 1, 900);
                    $newEmail = $emailCount + 1;
                }

                Cache::add($phoneRateKey, 0, 900);
                $newPhone = Cache::increment($phoneRateKey);
                if ($newPhone === false) {
                    Cache::put($phoneRateKey, $phoneCount + 1, 900);
                    $newPhone = $phoneCount + 1;
                }

                return ((int) $newEmail > self::MAX_OTP_REQUESTS_PER_CONTACT)
                    || ((int) $newPhone > self::MAX_OTP_REQUESTS_PER_CONTACT);
            });

        if ($rateExceeded) {
            return response()->json([
                'message' => 'Terlalu banyak permintaan kode OTP untuk email atau nomor HP ini. Silakan coba lagi setelah 15 menit.',
            ], 429);
        }

        $regKey = Str::random(32);
        $otp = $otpService->generateOtp();
        $method = $validated['verification_method'];

        $target = $method === 'email' ? $validated['email'] : $normalizedPhone;
        $maskedTarget = $otpService->maskTarget($target, $method);

        // Kirim Kode OTP terlebih dahulu; jangan simpan sesi pendaftaran / cooldown bila layanan gagal mengirim
        if ($method === 'email') {
            $sent = $otpService->sendEmailOtp($validated['email'], $otp, $validated['owner_name'], $validated['store_name']);
            $msg = "Kode verifikasi 6-digit telah dikirim ke email {$maskedTarget}.";
        } else {
            $sent = $otpService->sendWhatsAppOtp($normalizedPhone, $otp, $validated['owner_name'], $validated['store_name']);
            $msg = "Kode verifikasi 6-digit telah dikirim ke WhatsApp nomor {$maskedTarget}.";
        }

        if (!$sent) {
            // Kembalikan kuota permintaan bila pengiriman benar-benar gagal
            Cache::lock($contactLockKey, 25)
                ->betweenBlockedAttemptsSleepFor(50)
                ->block(10, function () use ($emailRateKey, $phoneRateKey) {
                    $curEmail = (int) Cache::get($emailRateKey, 0);
                    if ($curEmail > 0) {
                        Cache::put($emailRateKey, $curEmail - 1, 900);
                    }
                    $curPhone = (int) Cache::get($phoneRateKey, 0);
                    if ($curPhone > 0) {
                        Cache::put($phoneRateKey, $curPhone - 1, 900);
                    }
                });

            return response()->json([
                'message' => 'Gagal mengirim kode verifikasi OTP. Silakan coba lagi atau pilih metode verifikasi lain.',
            ], 503);
        }

        // Hash kata sandi dan normalisasi nomor HP SEBELUM disimpan ke cache agar password polos tidak pernah tersimpan di tabel cache
        $pendingPayload = $validated;
        $pendingPayload['phone'] = $normalizedPhone;
        $pendingPayload['password'] = Hash::make($validated['password']);

        // Simpan data pendaftaran sementara ke Cache (15 menit)
        $otpService->storePendingRegistration($regKey, $pendingPayload, $otp, $method);

        return response()->json([
            'message' => $msg,
            'registration_key' => $regKey,
            'method' => $method,
            'target' => $maskedTarget,
            'resend_cooldown_seconds' => 60,
            // Sertakan debug_otp jika di environment local untuk memudahkan testing
            'debug_otp' => app()->environment('local') ? $otp : null,
        ]);
    }

    /**
     * Langkah 1b: Kirim Ulang Kode OTP (terlindungi lock + cooldown atomik + batas resend)
     */
    public function resendOtp(Request $request, OtpVerificationService $otpService)
    {
        $validated = $request->validate([
            'registration_key' => 'required|string|max:255',
            'method' => 'nullable|in:email,whatsapp',
        ]);

        $regKey = $validated['registration_key'];

        return $otpService->withRegistrationLock($regKey, function () use ($validated, $regKey, $otpService) {
            $pendingData = \Illuminate\Support\Facades\Cache::get("reg_pending_{$regKey}");
            if (!$pendingData) {
                return response()->json([
                    'message' => 'Sesi pendaftaran telah kadaluarsa. Silakan ulangi pengisian formulir.',
                ], 404);
            }

            $resendCountKey = "reg_resend_count_{$regKey}";
            $currentResends = (int) \Illuminate\Support\Facades\Cache::get($resendCountKey, 0);
            if ($currentResends >= self::MAX_RESEND_COUNT) {
                return response()->json([
                    'message' => 'Batas kirim ulang kode OTP telah tercapai. Silakan ulangi pendaftaran beberapa saat lagi.',
                ], 429);
            }

            $cooldownKey = "reg_cooldown_{$regKey}";
            if (!\Illuminate\Support\Facades\Cache::add($cooldownKey, true, 60)) {
                return response()->json([
                    'message' => 'Harap tunggu beberapa saat sebelum meminta kode baru.',
                ], 429);
            }

            $method = $validated['method'] ?? \Illuminate\Support\Facades\Cache::get("reg_method_{$regKey}", 'email');
            $otp = $otpService->generateOtp();

            $target = $method === 'email' ? $pendingData['email'] : $pendingData['phone'];
            $maskedTarget = $otpService->maskTarget($target, $method);

            if ($method === 'email') {
                $sent = $otpService->sendEmailOtp($pendingData['email'], $otp, $pendingData['owner_name'], $pendingData['store_name']);
                $msg = "Kode verifikasi baru telah dikirim ke email {$maskedTarget}.";
            } else {
                $sent = $otpService->sendWhatsAppOtp($pendingData['phone'], $otp, $pendingData['owner_name'], $pendingData['store_name']);
                $msg = "Kode verifikasi baru telah dikirim ke WhatsApp nomor {$maskedTarget}.";
            }

            if (!$sent) {
                \Illuminate\Support\Facades\Cache::forget($cooldownKey);

                return response()->json([
                    'message' => 'Gagal mengirim ulang kode verifikasi OTP. Silakan coba lagi atau gunakan metode verifikasi lain.',
                ], 503);
            }

            \Illuminate\Support\Facades\Cache::put($resendCountKey, $currentResends + 1, 900);

            // Perbarui OTP dan method di Cache secara atomik di dalam lock
            $otpService->storePendingRegistration($regKey, $pendingData, $otp, $method);

            return response()->json([
                'message' => $msg,
                'method' => $method,
                'target' => $maskedTarget,
                'resend_cooldown_seconds' => 60,
                'debug_otp' => app()->environment('local') ? $otp : null,
            ]);
        }, 15);
    }

    /**
     * Langkah 2: Verifikasi Kode OTP dan Buat Toko + Akun Superadmin
     */
    public function verifyAndRegister(
        Request $request, 
        OtpVerificationService $otpService, 
        StoreInitializerService $initializer
    ) {
        $validated = $request->validate([
            'registration_key' => 'required|string|max:255',
            'otp' => ['required', 'string', 'regex:/^[0-9]{6}$/'],
        ], [
            'otp.regex' => 'Kode OTP harus berupa 6 digit angka.',
        ]);

        $regKey = $validated['registration_key'];

        // Bungkus verifikasi OTP + pembuatan toko/user + clearPendingRegistration dalam satu lock
        // agar OTP registrasi benar-benar sekali pakai dan 2 request paralel valid tidak bertabrakan/membuat 2 toko
        return $otpService->withRegistrationLock($regKey, function () use ($validated, $regKey, $otpService, $initializer) {
            $pendingData = $otpService->verifyRegistrationOtpInLock($regKey, $validated['otp']);

            if (!$pendingData) {
                if ($otpService->hasExceededOtpAttempts($regKey)) {
                    return response()->json([
                        'message' => 'Terlalu banyak percobaan kode OTP yang salah. Kode telah dinonaktifkan, silakan kirim ulang kode OTP.',
                        'errors' => [
                            'otp' => ['Terlalu banyak percobaan kode OTP yang salah. Silakan kirim ulang kode OTP.'],
                        ],
                    ], 429);
                }

                return response()->json([
                    'message' => 'Kode verifikasi yang Anda masukkan salah atau sudah kadaluarsa.',
                    'errors' => [
                        'otp' => ['Kode verifikasi yang Anda masukkan salah atau sudah kadaluarsa.'],
                    ],
                ], 422);
            }

            // Jalankan pembuatan data toko & akun dalam DB Transaction
            $result = DB::transaction(function () use ($pendingData, $initializer, $otpService, $regKey) {
                // 0. Re-cek keunikan email & phone di dalam DB transaction (lockForUpdate) untuk cegah race condition
                $emailExists = User::withoutGlobalScopes()
                    ->where('email', $pendingData['email'])
                    ->lockForUpdate()
                    ->exists();

                if ($emailExists) {
                    throw ValidationException::withMessages([
                        'email' => ['Email ini sudah terdaftar. Silakan gunakan email lain atau login.'],
                    ]);
                }

                $rawPhone = (string) $pendingData['phone'];
                $cleanedPhone = preg_replace('/[^0-9]/', '', $rawPhone);
                $formattedPhone = $otpService->formatPhoneNumber($rawPhone);
                $localPhone = str_starts_with($formattedPhone, '62') ? ('0' . substr($formattedPhone, 2)) : $formattedPhone;

                $phoneExists = User::withoutGlobalScopes()
                    ->where(function ($q) use ($rawPhone, $cleanedPhone, $formattedPhone, $localPhone) {
                        $q->where('phone', $rawPhone)
                          ->orWhere('phone', $cleanedPhone)
                          ->orWhere('phone', $formattedPhone)
                          ->orWhere('phone', $localPhone);
                    })
                    ->lockForUpdate()
                    ->exists();

                if ($phoneExists) {
                    throw ValidationException::withMessages([
                        'phone' => ['Nomor WhatsApp / HP ini sudah terdaftar. Silakan gunakan nomor lain atau login.'],
                    ]);
                }

                // 1. Buat Record Toko Baru dengan Kode & Slug Toko Unik (terlindungi lockForUpdate + fallback alfanumerik)
                $prefix = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', $pendingData['store_name']), 0, 5)) ?: 'STORE';
                $code = $prefix . random_int(10, 99);
                $attempts = 0;
                while (Store::where('code', $code)->lockForUpdate()->exists()) {
                    $attempts++;
                    $code = $attempts < 20
                        ? ($prefix . random_int(100, 999))
                        : ($prefix . strtoupper(Str::random(4)));
                }

                $baseSlug = Str::slug($pendingData['store_name']) ?: 'store';
                $slug = $baseSlug . '-' . strtolower(Str::random(6));
                while (Store::where('slug', $slug)->lockForUpdate()->exists()) {
                    $slug = $baseSlug . '-' . strtolower(Str::random(6));
                }

                $store = Store::create([
                    'name' => $pendingData['store_name'],
                    'code' => $code,
                    'slug' => $slug,
                    'address' => $pendingData['store_address'] ?? null,
                    'phone' => $formattedPhone,
                    'payout_bank_name' => $pendingData['payout_bank_name'] ?? null,
                    'payout_account_number' => $pendingData['payout_account_number'] ?? null,
                    'payout_account_holder' => $pendingData['payout_account_holder'] ?? null,
                    'tax_rate_percent' => 11.00,
                    'status' => 'active',
                ]);

                // 2. Inisialisasi Akuntansi & Metode Pembayaran Toko Bawaan
                $initializer->initializeStore($store);

                // 3. Buat Akun Pemilik (Superadmin Toko) yang Sudah Terverifikasi
                $ownerPassword = Hash::isHashed((string) $pendingData['password'])
                    ? (string) $pendingData['password']
                    : Hash::make((string) $pendingData['password']);

                $owner = User::create([
                    'store_id' => $store->id,
                    'name' => $pendingData['owner_name'],
                    'username' => 'admin',
                    'email' => $pendingData['email'],
                    'phone' => $formattedPhone,
                    'password' => $ownerPassword,
                ]);
                $owner->email_verified_at = now();
                $owner->save();

                $owner->assignRole('Superadmin');

                // 4. Buat Akun Kasir Default dengan email unik & password acak kuat (pemilik dapat menyetel PIN/password di menu Pengguna)
                $cashierEmail = 'kasir_' . strtolower($code) . '@pos.local';
                while (User::withoutGlobalScopes()->withTrashed()->where('email', $cashierEmail)->lockForUpdate()->exists()) {
                    $cashierEmail = 'kasir_' . strtolower($code) . '_' . strtolower(Str::random(4)) . '@pos.local';
                }

                $cashier = User::create([
                    'store_id' => $store->id,
                    'name' => 'Kasir 1',
                    'username' => 'kasir',
                    'email' => $cashierEmail,
                    'phone' => null,
                    'password' => Hash::make(Str::password(16)),
                ]);
                $cashier->email_verified_at = now();
                $cashier->save();

                $cashier->assignRole('Kasir');

                // 5. Generate Token Login Otomatis Pemilik sesuai masa berlaku sanctum.expiration
                $expirationMinutes = config('sanctum.expiration');
                $expiresAt = is_numeric($expirationMinutes) && (int) $expirationMinutes > 0
                    ? now()->addMinutes((int) $expirationMinutes)
                    : null;
                $token = $owner->createToken('auth_token', ['*'], $expiresAt)->plainTextToken;

                // Bersihkan data sementara dari cache secara atomik di dalam lock yang sama
                $otpService->clearPendingRegistration($regKey);

                return [
                    'token' => $token,
                    'expires_at' => $expiresAt?->toIso8601String(),
                    'user' => [
                        'id' => $owner->id,
                        'store_id' => $store->id,
                        'name' => $owner->name,
                        'email' => $owner->email,
                        'roles' => ['Superadmin'],
                    ],
                    'store' => [
                        'id' => $store->id,
                        'name' => $store->name,
                        'code' => $store->code,
                        'address' => $store->address,
                    ],
                ];
            });

            return response()->json([
                'message' => 'Verifikasi berhasil! Pendaftaran toko Anda telah aktif.',
                'access_token' => $result['token'],
                'token_type' => 'Bearer',
                'expires_at' => $result['expires_at'],
                'user' => $result['user'],
                'store' => $result['store'],
            ], 201);
        }, 15);
    }

    /**
     * Legacy Direct Register dinonaktifkan untuk mencegah bypass verifikasi OTP
     */
    public function register(Request $request, StoreInitializerService $initializer)
    {
        return response()->json([
            'message' => 'Endpoint pendaftaran langsung telah dinonaktifkan. Silakan gunakan alur verifikasi OTP.',
        ], 410);
    }
}