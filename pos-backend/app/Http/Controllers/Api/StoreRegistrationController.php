<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Models\User;
use App\Services\OtpVerificationService;
use App\Services\StoreInitializerService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class StoreRegistrationController extends Controller
{
    /**
     * Cek Ketersediaan Email & Nomor HP (Dipanggil dari Langkah 1 sebelum ke Langkah 2)
     */
    public function checkAvailability(Request $request, OtpVerificationService $otpService)
    {
        $validated = $request->validate([
            'email' => 'required|email|unique:users,email',
            'phone' => [
                'required',
                'string',
                'max:25',
                function ($attribute, $value, $fail) use ($otpService) {
                    $cleaned = preg_replace('/[^0-9]/', '', $value);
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
        $validated = $request->validate([
            'store_name' => 'required|string|max:100',
            'store_address' => 'nullable|string|max:255',
            'owner_name' => 'required|string|max:100',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:6',
            'phone' => [
                'required',
                'string',
                'max:25',
                function ($attribute, $value, $fail) use ($otpService) {
                    $cleaned = preg_replace('/[^0-9]/', '', $value);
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
            'payout_bank_name' => 'nullable|string|max:50',
            'payout_account_number' => 'nullable|string|max:50',
            'payout_account_holder' => 'nullable|string|max:100',
        ], [
            'email.unique' => 'Email ini sudah terdaftar. Silakan gunakan email lain atau login.',
            'password.min' => 'Kata sandi minimal terdiri dari 6 karakter.',
            'verification_method.in' => 'Metode verifikasi harus berupa email atau whatsapp.',
        ]);

        $regKey = Str::random(32);
        $otp = $otpService->generateOtp();
        $method = $validated['verification_method'];

        // Simpan data pendaftaran sementara ke Cache (15 menit)
        $otpService->storePendingRegistration($regKey, $validated, $otp, $method);

        $target = $method === 'email' ? $validated['email'] : $validated['phone'];
        $maskedTarget = $otpService->maskTarget($target, $method);

        // Kirim Kode OTP ke saluran yang dipilih
        if ($method === 'email') {
            $otpService->sendEmailOtp($validated['email'], $otp, $validated['owner_name'], $validated['store_name']);
            $msg = "Kode verifikasi 6-digit telah dikirim ke email {$maskedTarget}.";
        } else {
            $otpService->sendWhatsAppOtp($validated['phone'], $otp, $validated['owner_name'], $validated['store_name']);
            $msg = "Kode verifikasi 6-digit telah dikirim ke WhatsApp nomor {$maskedTarget}.";
        }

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
     * Langkah 1b: Kirim Ulang Kode OTP (bisa beralih dari Email ke WhatsApp atau sebaliknya)
     */
    public function resendOtp(Request $request, OtpVerificationService $otpService)
    {
        $validated = $request->validate([
            'registration_key' => 'required|string',
            'method' => 'nullable|in:email,whatsapp',
        ]);

        $regKey = $validated['registration_key'];

        if ($otpService->isCoolingDown($regKey)) {
            return response()->json([
                'message' => 'Harap tunggu beberapa saat sebelum meminta kode baru.',
            ], 429);
        }

        $pendingData = \Illuminate\Support\Facades\Cache::get("reg_pending_{$regKey}");
        if (!$pendingData) {
            return response()->json([
                'message' => 'Sesi pendaftaran telah kadaluarsa. Silakan ulangi pengisian formulir.',
            ], 404);
        }

        $method = $validated['method'] ?? \Illuminate\Support\Facades\Cache::get("reg_method_{$regKey}", 'email');
        $otp = $otpService->generateOtp();

        // Perbarui OTP dan method di Cache
        $otpService->storePendingRegistration($regKey, $pendingData, $otp, $method);

        $target = $method === 'email' ? $pendingData['email'] : $pendingData['phone'];
        $maskedTarget = $otpService->maskTarget($target, $method);

        if ($method === 'email') {
            $otpService->sendEmailOtp($pendingData['email'], $otp, $pendingData['owner_name'], $pendingData['store_name']);
            $msg = "Kode verifikasi baru telah dikirim ke email {$maskedTarget}.";
        } else {
            $otpService->sendWhatsAppOtp($pendingData['phone'], $otp, $pendingData['owner_name'], $pendingData['store_name']);
            $msg = "Kode verifikasi baru telah dikirim ke WhatsApp nomor {$maskedTarget}.";
        }

        return response()->json([
            'message' => $msg,
            'method' => $method,
            'target' => $maskedTarget,
            'resend_cooldown_seconds' => 60,
            'debug_otp' => app()->environment('local') ? $otp : null,
        ]);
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
            'registration_key' => 'required|string',
            'otp' => 'required|string|size:6',
        ], [
            'otp.size' => 'Kode OTP harus berupa 6 digit angka.',
        ]);

        $pendingData = $otpService->verifyRegistrationOtp($validated['registration_key'], $validated['otp']);

        if (!$pendingData) {
            return response()->json([
                'message' => 'Kode verifikasi yang Anda masukkan salah atau sudah kadaluarsa.',
                'errors' => [
                    'otp' => ['Kode verifikasi yang Anda masukkan salah atau sudah kadaluarsa.'],
                ],
            ], 422);
        }

        // Jalankan pembuatan data toko & akun dalam DB Transaction
        $result = DB::transaction(function () use ($pendingData, $initializer, $otpService, $validated) {
            // 1. Buat Record Toko Baru dengan Kode Toko Unik
            $prefix = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', $pendingData['store_name']), 0, 5)) ?: 'STORE';
            $code = $prefix . rand(10, 99);
            while (Store::where('code', $code)->exists()) {
                $code = $prefix . rand(100, 999);
            }

            $store = Store::create([
                'name' => $pendingData['store_name'],
                'code' => $code,
                'slug' => Str::slug($pendingData['store_name']) . '-' . time(),
                'address' => $pendingData['store_address'] ?? null,
                'phone' => $pendingData['phone'],
                'payout_bank_name' => $pendingData['payout_bank_name'] ?? null,
                'payout_account_number' => $pendingData['payout_account_number'] ?? null,
                'payout_account_holder' => $pendingData['payout_account_holder'] ?? null,
                'tax_rate_percent' => 11.00,
                'status' => 'active',
            ]);

            // 2. Inisialisasi Akuntansi & Metode Pembayaran Toko Bawaan
            $initializer->initializeStore($store);

            // 3. Buat Akun Pemilik (Superadmin Toko) yang Sudah Terverifikasi
            $owner = User::create([
                'store_id' => $store->id,
                'name' => $pendingData['owner_name'],
                'username' => 'admin',
                'email' => $pendingData['email'],
                'phone' => $pendingData['phone'],
                'password' => Hash::make($pendingData['password']),
                'email_verified_at' => now(),
            ]);

            $owner->assignRole('Superadmin');

            // 4. Buat Akun Kasir Default (username: kasir, password: 123456)
            $cashier = User::create([
                'store_id' => $store->id,
                'name' => 'Kasir 1',
                'username' => 'kasir',
                'email' => 'kasir_' . strtolower($code) . '@pos.local',
                'phone' => null,
                'password' => Hash::make('123456'),
                'email_verified_at' => now(),
            ]);

            $cashier->assignRole('Kasir');

            // 5. Generate Token Login Otomatis Pemilik
            $token = $owner->createToken('auth_token')->plainTextToken;

            // Bersihkan data sementara dari cache
            $otpService->clearPendingRegistration($validated['registration_key']);

            return [
                'token' => $token,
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
            'user' => $result['user'],
            'store' => $result['store'],
        ], 201);
    }

    /**
     * Legacy Direct Register (tetap dipertahankan untuk kompatibilitas jika dibutuhkan)
     */
    public function register(Request $request, StoreInitializerService $initializer)
    {
        $validated = $request->validate([
            'store_name' => 'required|string|max:100',
            'store_address' => 'nullable|string|max:255',
            'owner_name' => 'required|string|max:100',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:6',
            'phone' => [
                'required',
                'string',
                'max:25',
                function ($attribute, $value, $fail) {
                    $cleaned = preg_replace('/[^0-9]/', '', $value);
                    $formatted = str_starts_with($cleaned, '0') ? ('62' . substr($cleaned, 1)) : $cleaned;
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
            'payout_bank_name' => 'nullable|string|max:50',
            'payout_account_number' => 'nullable|string|max:50',
            'payout_account_holder' => 'nullable|string|max:100',
        ], [
            'email.unique' => 'Email ini sudah terdaftar. Silakan gunakan email lain atau login.',
            'password.min' => 'Kata sandi minimal terdiri dari 6 karakter.',
        ]);

        $result = DB::transaction(function () use ($validated, $initializer) {
            $prefix = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', $validated['store_name']), 0, 5)) ?: 'STORE';
            $code = $prefix . rand(10, 99);
            while (Store::where('code', $code)->exists()) {
                $code = $prefix . rand(100, 999);
            }

            $store = Store::create([
                'name' => $validated['store_name'],
                'code' => $code,
                'slug' => Str::slug($validated['store_name']) . '-' . time(),
                'address' => $validated['store_address'] ?? null,
                'phone' => $validated['phone'],
                'payout_bank_name' => $validated['payout_bank_name'] ?? null,
                'payout_account_number' => $validated['payout_account_number'] ?? null,
                'payout_account_holder' => $validated['payout_account_holder'] ?? null,
                'tax_rate_percent' => 11.00,
                'status' => 'active',
            ]);

            $initializer->initializeStore($store);

            $owner = User::create([
                'store_id' => $store->id,
                'name' => $validated['owner_name'],
                'username' => 'admin',
                'email' => $validated['email'],
                'phone' => $validated['phone'],
                'password' => Hash::make($validated['password']),
                'email_verified_at' => now(),
            ]);

            $owner->assignRole('Superadmin');

            $cashier = User::create([
                'store_id' => $store->id,
                'name' => 'Kasir 1',
                'username' => 'kasir',
                'email' => 'kasir_' . strtolower($code) . '@pos.local',
                'phone' => null,
                'password' => Hash::make('123456'),
                'email_verified_at' => now(),
            ]);

            $cashier->assignRole('Kasir');

            $token = $owner->createToken('auth_token')->plainTextToken;

            return [
                'token' => $token,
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
            'message' => 'Pendaftaran toko berhasil! Selamat datang di POS.',
            'access_token' => $result['token'],
            'token_type' => 'Bearer',
            'user' => $result['user'],
            'store' => $result['store'],
        ], 201);
    }
}