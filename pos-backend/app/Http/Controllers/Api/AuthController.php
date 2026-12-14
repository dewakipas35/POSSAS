<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\OtpVerificationService;
use App\Support\PasswordPolicy;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use OpenApi\Annotations as OA;

class AuthController extends Controller
{
    private const MAX_RESET_OTP_ATTEMPTS = 5;
    private const MAX_RESET_OTP_REQUESTS_PER_ACCOUNT = 3;
    /**
     * @OA\Post(
     * path="/api/v1/login",
     * summary="User Login",
     * tags={"Authentication"},
     * @OA\RequestBody(
     * required=true,
     * description="Kredensial user untuk login",
     * @OA\JsonContent(
     * required={"email","password"},
     * @OA\Property(property="email", type="string", format="email", example="admin@example.com"),
     * @OA\Property(property="password", type="string", format="password", example="password")
     * )
     * ),
     * @OA\Response(
     * response=200,
     * description="Login berhasil",
     * @OA\JsonContent(
     * @OA\Property(property="message", type="string", example="Login berhasil"),
     * @OA\Property(property="access_token", type="string"),
     * @OA\Property(property="token_type", type="string", example="Bearer"),
     * )
     * ),
     * @OA\Response(
     * response=401,
     * description="Unauthorized / Kredensial salah"
     * )
     * )
     */
    public function login(Request $request)
    {
        // 1. Mode Login Kasir via Kode Toko + Username + Password/PIN
        if ($request->filled('store_code') && $request->filled('username')) {
            $validated = $request->validate([
                'store_code' => 'required|string|max:100',
                'username' => 'required|string|max:255',
                'password' => 'required|string|max:128',
            ]);

            $storeCode = trim($validated['store_code']);
            $username = trim($validated['username']);
            $store = \App\Models\Store::where('code', strtoupper($storeCode))
                ->orWhere('slug', strtolower($storeCode))
                ->first();

            if (!$store) {
                return response()->json([
                    'message' => "Kode Toko '{$storeCode}' tidak ditemukan. Mohon periksa kembali."
                ], Response::HTTP_NOT_FOUND);
            }

            $user = User::query()
                ->where('store_id', $store->id)
                ->where(function ($q) use ($username) {
                    $q->where('username', $username)
                      ->orWhere('email', $username);
                })
                ->first();

            if (!$user || !\Illuminate\Support\Facades\Hash::check($validated['password'], $user->password)) {
                return response()->json([
                    'message' => 'Username atau PIN / Password kasir salah.'
                ], Response::HTTP_UNAUTHORIZED);
            }

            // Periksa status aktif toko SETELAH kredensial terverifikasi agar tidak membocorkan status toko kepada penyerang
            if ($store->status !== 'active') {
                return response()->json([
                    'message' => 'Toko ini sedang tidak aktif atau ditangguhkan. Silakan hubungi administrator platform.'
                ], Response::HTTP_FORBIDDEN);
            }

            $issued = $this->issueAuthToken($user);
            $user->load(['roles', 'store']);

            return response()->json([
                'message' => 'Login kasir berhasil',
                'access_token' => $issued['token'],
                'token_type' => 'Bearer',
                'expires_at' => $issued['expires_at'],
                'user' => [
                    'id' => $user->id,
                    'store_id' => $user->store_id,
                    'name' => $user->name,
                    'username' => $user->username,
                    'email' => $user->email,
                    'roles' => $user->roles->pluck('name'),
                    'store' => [
                        'id' => $store->id,
                        'name' => $store->name,
                        'code' => $store->code,
                        'address' => $store->address,
                    ],
                ]
            ]);
        }

        // 2. Mode Login Pemilik / Developer via Email / No. HP / Username & Password
        if (!$request->filled('email') && $request->filled('username')) {
            $credentials = $request->validate([
                'username' => 'required|string|max:255',
                'password' => 'required|string|max:128',
            ]);
            $identifier = trim($credentials['username']);
        } else {
            $credentials = $request->validate([
                'email' => 'required|string|max:255',
                'password' => 'required|string|max:128',
            ]);
            $identifier = trim($credentials['email']);
        }

        // Cari user aktif (tanpa soft-deleted) berdasarkan email atau nomor HP (termasuk normalisasi 08/628)
        $user = null;
        if (filter_var($identifier, FILTER_VALIDATE_EMAIL)) {
            $user = User::query()->where('email', $identifier)->first();
        } else {
            $cleanedPhone = preg_replace('/[^0-9]/', '', $identifier);
            if ($cleanedPhone !== '' && strlen($cleanedPhone) >= 8 && preg_match('/^[0-9+\-\s().]+$/', $identifier)) {
                $otpService = app(OtpVerificationService::class);
                $formattedPhone = $otpService->formatPhoneNumber($identifier);
                $localPhone = str_starts_with($formattedPhone, '62') ? ('0' . substr($formattedPhone, 2)) : $formattedPhone;

                $phoneMatches = User::query()
                    ->where(function ($q) use ($identifier, $cleanedPhone, $formattedPhone, $localPhone) {
                        $q->where('phone', $identifier)
                          ->orWhere('phone', $cleanedPhone)
                          ->orWhere('phone', $formattedPhone)
                          ->orWhere('phone', $localPhone);
                    })
                    ->get();

                if ($phoneMatches->count() > 1) {
                    return response()->json([
                        'message' => 'Nomor HP ini terkait dengan lebih dari satu akun. Silakan login menggunakan email atau hubungi admin.',
                    ], Response::HTTP_UNPROCESSABLE_ENTITY);
                }

                $user = $phoneMatches->first();
            } else {
                $user = User::query()
                    ->where('email', $identifier)
                    ->orWhere('phone', $identifier)
                    ->first();
            }
        }

        // Jika tidak cocok dengan email/phone, cek berdasarkan username (hanya user aktif).
        // Tolak jika username sama dipakai di >1 toko tanpa store_code agar tidak salah pilih toko.
        if (!$user) {
            $usernameMatches = User::query()
                ->where('username', $identifier)
                ->get();

            if ($usernameMatches->count() > 1) {
                return response()->json([
                    'message' => 'Username ini digunakan di beberapa toko. Silakan masukkan Kode Toko (store_code) untuk login.',
                    'errors' => [
                        'store_code' => ['Username digunakan di lebih dari satu toko. Silakan masukkan Kode Toko (store_code).'],
                    ],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $user = $usernameMatches->first();
        }

        if (!$user || !\Illuminate\Support\Facades\Hash::check($credentials['password'], $user->password)) {
            return response()->json(['message' => 'Email/No. HP atau password salah.'], Response::HTTP_UNAUTHORIZED);
        }

        // Pastikan toko pemilik/kasir masih berstatus active (Developer memiliki store_id = null)
        if ($user->store_id !== null) {
            $userStore = \App\Models\Store::find($user->store_id);
            if (!$userStore || $userStore->status !== 'active') {
                return response()->json([
                    'message' => 'Akun toko Anda sedang tidak aktif atau ditangguhkan. Silakan hubungi administrator platform.'
                ], Response::HTTP_FORBIDDEN);
            }
        }

        $issued = $this->issueAuthToken($user);
        $user->load(['roles', 'store']);

        return response()->json([
            'message' => 'Login berhasil',
            'access_token' => $issued['token'],
            'token_type' => 'Bearer',
            'expires_at' => $issued['expires_at'],
            'user' => [
                'id' => $user->id,
                'store_id' => $user->store_id,
                'name' => $user->name,
                'username' => $user->username,
                'email' => $user->email,
                'phone' => $user->phone,
                'roles' => $user->roles->pluck('name'),
                'store' => $user->store ? [
                    'id' => $user->store->id,
                    'name' => $user->store->name,
                    'code' => $user->store->code,
                    'address' => $user->store->address,
                    'phone' => $user->store->phone,
                ] : null,
            ]
        ]);
    }

    /**
     * Kirim Kode OTP Lupa Sandi
     */
    public function sendResetOtp(Request $request, OtpVerificationService $otpService)
    {
        $validated = $request->validate([
            'identifier' => 'required|string|max:255',
        ]);

        $identifier = trim($validated['identifier']);
        $genericMessage = 'Jika akun terdaftar, kode OTP reset sandi telah dikirim ke kontak yang terdaftar.';
        $resetToken = Str::random(40);
        $displayTarget = $this->maskContact($identifier);

        // 1. Cari user aktif (bukan soft-deleted) HANYA berdasarkan email atau phone (username tidak diterima)
        $user = null;
        if (filter_var($identifier, FILTER_VALIDATE_EMAIL)) {
            $user = User::query()
                ->where('email', $identifier)
                ->first();
        } else {
            $cleanedPhone = preg_replace('/[^0-9]/', '', $identifier);
            if ($cleanedPhone !== '' && strlen($cleanedPhone) >= 8) {
                $formattedPhone = $otpService->formatPhoneNumber($identifier);
                $localPhone = str_starts_with($formattedPhone, '62') ? ('0' . substr($formattedPhone, 2)) : $formattedPhone;

                $phoneMatches = User::query()
                    ->where(function ($q) use ($identifier, $cleanedPhone, $formattedPhone, $localPhone) {
                        $q->where('phone', $identifier)
                          ->orWhere('phone', $cleanedPhone)
                          ->orWhere('phone', $formattedPhone)
                          ->orWhere('phone', $localPhone);
                    })
                    ->get();

                if ($phoneMatches->count() === 1) {
                    $user = $phoneMatches->first();
                } elseif ($phoneMatches->count() > 1) {
                    \Illuminate\Support\Facades\Log::warning('Password reset OTP skipped due to ambiguous phone match across multiple active accounts.');
                }
            }
        }

        // 2. Jika tidak ditemukan, toko tidak aktif, atau tidak punya kontak terdaftar, kembalikan respons generik 200
        if ($user && $user->store_id !== null) {
            $userStore = \App\Models\Store::find($user->store_id);
            if (!$userStore || $userStore->status !== 'active') {
                $user = null;
            }
        }

        $primaryContact = $user ? ($user->phone ?: $user->email) : null;
        if (!$user || empty($primaryContact) || trim((string) $primaryContact) === '') {
            return response()->json([
                'message' => $genericMessage,
                'reset_token' => $resetToken,
                'target' => $displayTarget,
                'expires_in_seconds' => 900,
            ]);
        }

        // 2b. Batas permintaan OTP per akun (maks 3 kali per 15 menit; respons tetap generik 200)
        // Gunakan lock + atomic add/increment agar burst paralel tidak menembus batas 3 permintaan
        $resetKey = !empty($user->email) ? $user->email : "user:{$user->id}";
        $accountRateKey = "reset_otp_req_count_{$resetKey}";
        $rateExceeded = Cache::lock('otp_lock_reset_req_' . sha1($accountRateKey), 25)
            ->betweenBlockedAttemptsSleepFor(50)
            ->block(10, function () use ($accountRateKey) {
                Cache::add($accountRateKey, 0, 900);
                $reqCount = Cache::increment($accountRateKey);
                if ($reqCount === false) {
                    Cache::put($accountRateKey, 1, 900);
                    $reqCount = 1;
                }

                return (int) $reqCount > self::MAX_RESET_OTP_REQUESTS_PER_ACCOUNT;
            });

        if ($rateExceeded) {
            return response()->json([
                'message' => $genericMessage,
                'reset_token' => $resetToken,
                'target' => $displayTarget,
                'expires_in_seconds' => 900,
            ]);
        }

        // 3. Generate 6 Digit OTP (cryptographically secure)
        $otp = $otpService->generateOtp();

        // 4. Kirim OTP terlebih dahulu agar kegagalan layanan pengiriman tidak menimpa OTP valid sebelumnya atau membakar kuota
        $sent = $otpService->sendOtpToContact(
            (string) $primaryContact,
            $otp,
            'reset sandi',
            $user->name,
            15
        );

        if (!$sent && !empty($user->phone) && !empty($user->email) && $primaryContact === $user->phone) {
            $sent = $otpService->sendOtpToContact(
                (string) $user->email,
                $otp,
                'reset sandi',
                $user->name,
                15
            );
        }

        if (!$sent) {
            // Kembalikan 1 kuota permintaan bila pengiriman benar-benar gagal
            Cache::lock('otp_lock_reset_req_' . sha1($accountRateKey), 25)
                ->betweenBlockedAttemptsSleepFor(50)
                ->block(10, function () use ($accountRateKey) {
                    $current = (int) Cache::get($accountRateKey, 0);
                    if ($current > 0) {
                        Cache::put($accountRateKey, $current - 1, 900);
                    }
                });

            return response()->json([
                'message' => $genericMessage,
                'reset_token' => $resetToken,
                'target' => $displayTarget,
                'expires_in_seconds' => 900,
            ]);
        }

        // 5. Simpan ke database password_reset_tokens (jika memiliki email) dan Cache terikat ke reset_token + generation (15 menit)
        if (!empty($user->email)) {
            DB::table('password_reset_tokens')->updateOrInsert(
                ['email' => $user->email],
                [
                    'token' => Hash::make($otp),
                    'created_at' => now(),
                ]
            );
        }
        $resetGenKey = "reset_gen_{$resetKey}";
        $currentGen = (int) Cache::get($resetGenKey, 1);
        Cache::put($resetGenKey, $currentGen, 900);

        Cache::put("reset_otp_{$resetKey}", $otp, 900);
        Cache::put("reset_token_{$resetToken}", $resetKey, 900);
        Cache::put("reset_token_otp_{$resetToken}", $otp, 900);
        Cache::put("reset_token_gen_{$resetToken}", $currentGen, 900);
        Cache::forget("reset_token_attempts_{$resetToken}");

        return response()->json([
            'message' => $genericMessage,
            'reset_token' => $resetToken,
            'target' => $displayTarget,
            'expires_in_seconds' => 900,
        ]);
    }

    /**
     * Kunci lock cache untuk verifikasi & konsumsi OTP per reset_token.
     */
    private function resetOtpLockKey(string $resetToken): string
    {
        return 'otp_lock_reset_' . sha1($resetToken);
    }

    /**
     * Nonaktifkan token & OTP reset saat batas percobaan tercapai, tetapi pertahankan counter
     * percobaan (attemptsKey) sampai TTL habis agar tebakan paralel lanjutan tetap mendapat 429.
     */
    private function revokeResetTokenOnLockout(string $resetToken): void
    {
        Cache::forget("reset_token_{$resetToken}");
        Cache::forget("reset_token_otp_{$resetToken}");
        Cache::forget("reset_token_gen_{$resetToken}");
    }

    /**
     * Invalidate OTP reset password untuk reset_token tertentu (dan naikkan generasi akun agar seluruh
     * reset_token lama ikut tidak berlaku segera setelah password berhasil direset).
     */
    private function invalidateResetOtp(string $resetKey, ?string $resetToken = null, bool $clearAccountTokens = false): void
    {
        if (!empty($resetToken)) {
            Cache::forget("reset_token_{$resetToken}");
            Cache::forget("reset_token_otp_{$resetToken}");
            Cache::forget("reset_token_gen_{$resetToken}");
            Cache::forget("reset_token_attempts_{$resetToken}");
        }

        if ($clearAccountTokens) {
            if (!str_starts_with($resetKey, 'user:')) {
                DB::table('password_reset_tokens')->where('email', $resetKey)->delete();
            }
            Cache::forget("reset_otp_{$resetKey}");
            // Naikkan generasi reset akun agar seluruh reset_token paralel sebelumnya langsung gugur (anti multi-token replay)
            $resetGenKey = "reset_gen_{$resetKey}";
            $nextGen = ((int) Cache::get($resetGenKey, 1)) + 1;
            Cache::put($resetGenKey, $nextGen, 900);
        }
    }

    /**
     * Verifikasi OTP reset password DI DALAM lock per reset_token dengan:
     * 1. Cek lockout terlebih dahulu,
     * 2. Naikkan counter percobaan secara atomik (Cache::add + Cache::increment) SEBELUM membandingkan OTP,
     * 3. Bandingkan dengan hash_equals() HANYA jika percobaan <= MAX_RESET_OTP_ATTEMPTS,
     * 4. Jika cocok, bersihkan counter (dan untuk resetPassword, seluruh update + invalidasi berjalan dalam lock yang sama).
     *
     * Mengembalikan array ['error' => JsonResponse|null, 'reset_key' => string|null].
     */
    private function verifyResetTokenAndOtpLocked(
        string $resetToken,
        string $otpInput,
        string $invalidSessionMessage
    ): array {
        $attemptsKey = "reset_token_attempts_{$resetToken}";

        // 1. Jika token ini sudah mencapai batas percobaan salah sebelumnya, langsung tolak 429
        if ((int) Cache::get($attemptsKey, 0) >= self::MAX_RESET_OTP_ATTEMPTS) {
            $this->revokeResetTokenOnLockout($resetToken);

            return [
                'error' => response()->json([
                    'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.'
                ], Response::HTTP_TOO_MANY_REQUESTS),
                'reset_key' => null,
            ];
        }

        // 2. Pastikan reset_token masih aktif (belum terpakai / belum kedaluwarsa / generasi akun belum naik)
        $mappedKey = Cache::get("reset_token_{$resetToken}");
        if (!$mappedKey) {
            return [
                'error' => response()->json([
                    'message' => $invalidSessionMessage
                ], Response::HTTP_UNPROCESSABLE_ENTITY),
                'reset_key' => null,
            ];
        }
        $resetKey = (string) $mappedKey;

        $tokenGen = Cache::get("reset_token_gen_{$resetToken}");
        if ($tokenGen !== null) {
            $currentGen = (int) Cache::get("reset_gen_{$resetKey}", 0);
            if ($currentGen !== (int) $tokenGen) {
                $this->invalidateResetOtp($resetKey, $resetToken, false);

                return [
                    'error' => response()->json([
                        'message' => $invalidSessionMessage
                    ], Response::HTTP_UNPROCESSABLE_ENTITY),
                    'reset_key' => null,
                ];
            }
        }

        // 3. Naikkan counter secara atomik SEBELUM perbandingan OTP
        Cache::add($attemptsKey, 0, 900);
        $attempts = Cache::increment($attemptsKey);
        if ($attempts === false) {
            Cache::put($attemptsKey, 1, 900);
            $attempts = 1;
        }
        $attempts = (int) $attempts;

        if ($attempts > self::MAX_RESET_OTP_ATTEMPTS) {
            $this->revokeResetTokenOnLockout($resetToken);

            return [
                'error' => response()->json([
                    'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.'
                ], Response::HTTP_TOO_MANY_REQUESTS),
                'reset_key' => null,
            ];
        }

        // 4. Bandingkan OTP dengan hash_equals hanya saat $attempts <= MAX_RESET_OTP_ATTEMPTS
        $tokenOtp = Cache::get("reset_token_otp_{$resetToken}");
        $isValid = false;

        if ($tokenGen !== null) {
            // Token modern selalu terikat ke OTP miliknya sendiri (tidak boleh fallback ke token lain / DB)
            if ($tokenOtp !== null && $tokenOtp !== '') {
                $isValid = hash_equals((string) $tokenOtp, $otpInput);
            }
        } else {
            $cachedOtp = ($tokenOtp !== null && $tokenOtp !== '')
                ? $tokenOtp
                : Cache::get("reset_otp_{$resetKey}");

            if ($cachedOtp !== null && $cachedOtp !== '') {
                $isValid = hash_equals((string) $cachedOtp, $otpInput);
            } elseif (!str_starts_with($resetKey, 'user:')) {
                $record = DB::table('password_reset_tokens')
                    ->where('email', $resetKey)
                    ->first();

                if (
                    $record &&
                    !\Carbon\Carbon::parse($record->created_at)->addMinutes(15)->isPast() &&
                    Hash::check($otpInput, $record->token)
                ) {
                    $isValid = true;
                }
            }
        }

        if (!$isValid) {
            if ($attempts >= self::MAX_RESET_OTP_ATTEMPTS) {
                $this->revokeResetTokenOnLockout($resetToken);

                return [
                    'error' => response()->json([
                        'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.'
                    ], Response::HTTP_TOO_MANY_REQUESTS),
                    'reset_key' => null,
                ];
            }

            return [
                'error' => response()->json([
                    'message' => 'Kode OTP salah atau telah kadaluarsa.'
                ], Response::HTTP_UNPROCESSABLE_ENTITY),
                'reset_key' => null,
            ];
        }

        // OTP benar: bersihkan counter percobaan gagal
        Cache::forget($attemptsKey);

        return [
            'error' => null,
            'reset_key' => $resetKey,
        ];
    }

    /**
     * Verifikasi Kode OTP
     */
    public function verifyResetOtp(Request $request)
    {
        $validated = $request->validate([
            'reset_token' => 'required|string|max:255',
            'otp' => ['required', 'string', 'regex:/^[0-9]{6}$/'],
        ]);

        $resetToken = $validated['reset_token'];
        $otpInput = trim($validated['otp']);

        return Cache::lock($this->resetOtpLockKey($resetToken), 25)
            ->betweenBlockedAttemptsSleepFor(50)
            ->block(10, function () use ($resetToken, $otpInput) {
                $check = $this->verifyResetTokenAndOtpLocked(
                    $resetToken,
                    $otpInput,
                    'Sesi reset password tidak valid atau telah kedaluwarsa.'
                );

                if ($check['error']) {
                    return $check['error'];
                }

                return response()->json([
                    'message' => 'Kode OTP berhasil diverifikasi!',
                    'valid' => true
                ]);
            });
    }

    /**
     * Reset Password dengan OTP (sekali pakai secara atomik dalam satu lock per reset_token)
     */
    public function resetPassword(Request $request)
    {
        $validated = $request->validate([
            'reset_token' => 'required|string|max:255',
            'otp' => ['required', 'string', 'regex:/^[0-9]{6}$/'],
            'password' => 'required|string|min:6|max:128|confirmed',
        ]);

        $resetToken = $validated['reset_token'];
        $otpInput = trim($validated['otp']);

        return Cache::lock($this->resetOtpLockKey($resetToken), 25)
            ->betweenBlockedAttemptsSleepFor(50)
            ->block(10, function () use ($request, $validated, $resetToken, $otpInput) {
                $check = $this->verifyResetTokenAndOtpLocked(
                    $resetToken,
                    $otpInput,
                    'Sesi reset password tidak valid atau telah kedaluwarsa. Mohon minta OTP baru.'
                );

                if ($check['error']) {
                    return $check['error'];
                }

                $resetKey = (string) $check['reset_key'];

                // Tentukan user aktif terlebih dahulu lalu terapkan kebijakan panjang password sesuai rolenya
                $user = str_starts_with($resetKey, 'user:')
                    ? User::query()->find((int) substr($resetKey, 5))
                    : User::query()->where('email', $resetKey)->first();
                if (!$user) {
                    $this->invalidateResetOtp($resetKey, $resetToken, false);
                    return response()->json(['message' => 'Akun tidak ditemukan.'], Response::HTTP_NOT_FOUND);
                }

                // Verifikasi ulang status aktif toko sebelum mengizinkan reset password
                if ($user->store_id !== null) {
                    $userStore = \App\Models\Store::find($user->store_id);
                    if (!$userStore || $userStore->status !== 'active') {
                        $this->invalidateResetOtp($resetKey, $resetToken, false);
                        return response()->json([
                            'message' => 'Akun toko Anda sedang dinonaktifkan atau ditangguhkan. Silakan hubungi pengelola.',
                        ], Response::HTTP_FORBIDDEN);
                    }
                }

                $minPasswordLength = PasswordPolicy::minLengthForUser($user);
                $request->validate([
                    'password' => ['required', 'string', "min:{$minPasswordLength}", 'max:128', 'confirmed'],
                ], [
                    'password.min' => "Kata sandi minimal {$minPasswordLength} karakter untuk peran akun Anda.",
                ]);

                DB::transaction(function () use ($user, $validated) {
                    $user->password = Hash::make($validated['password']);
                    $user->save();

                    // Cabut seluruh token Sanctum aktif setelah reset password secara atomik
                    $user->tokens()->delete();
                });

                // Hapus token reset & naikkan generasi akun secara atomik di dalam lock yang sama
                $this->invalidateResetOtp($resetKey, $resetToken, true);

                return response()->json([
                    'message' => 'Password berhasil diperbarui! Silakan login menggunakan password baru Anda.'
                ]);
            });
    }

    private function issueAuthToken(User $user): array
    {
        $expirationMinutes = config('sanctum.expiration');
        $expiresAt = is_numeric($expirationMinutes) && (int) $expirationMinutes > 0
            ? now()->addMinutes((int) $expirationMinutes)
            : null;

        $token = $user->createToken('auth_token', ['*'], $expiresAt)->plainTextToken;

        return [
            'token' => $token,
            'expires_at' => $expiresAt?->toIso8601String(),
        ];
    }

    private function maskContact(?string $contact): string
    {
        $contact = trim((string) ($contact ?? ''));
        if ($contact === '') {
            return '';
        }
        if (filter_var($contact, FILTER_VALIDATE_EMAIL)) {
            $parts = explode('@', $contact);
            $name = $parts[0];
            $domain = $parts[1] ?? '';
            $maskedName = strlen($name) <= 2 ? $name . '***' : substr($name, 0, 2) . '***' . substr($name, -1);
            return $maskedName . '@' . $domain;
        }
        $clean = preg_replace('/\D/', '', $contact);
        if (strlen($clean) >= 8) {
            return substr($clean, 0, 4) . '****' . substr($clean, -3);
        }
        return substr($contact, 0, 2) . '****';
    }

    public function logout(Request $request)
    {
        $token = $request->user()?->currentAccessToken();
        if ($token instanceof \Laravel\Sanctum\PersonalAccessToken) {
            $token->delete();
        }
        return response()->json(['message' => 'Logout berhasil']);
    }

    public function profile(Request $request)
    {
        return response()->json($request->user()->load(['roles', 'store']));
    }
}
