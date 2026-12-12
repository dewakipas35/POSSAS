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
                'store_code' => 'required|string',
                'username' => 'required|string',
                'password' => 'required|string',
            ]);

            $storeCode = trim($validated['store_code']);
            $store = \App\Models\Store::where('code', strtoupper($storeCode))
                ->orWhere('slug', strtolower($storeCode))
                ->orWhere('name', $storeCode)
                ->first();

            if (!$store) {
                return response()->json([
                    'message' => "Kode Toko '{$storeCode}' tidak ditemukan. Mohon periksa kembali."
                ], Response::HTTP_NOT_FOUND);
            }

            $user = User::withoutGlobalScopes()
                ->where('store_id', $store->id)
                ->where(function ($q) use ($validated) {
                    $q->where('username', $validated['username'])
                      ->orWhere('email', $validated['username']);
                })
                ->first();

            if (!$user || !\Illuminate\Support\Facades\Hash::check($validated['password'], $user->password)) {
                return response()->json([
                    'message' => "Username atau PIN / Password kasir salah untuk toko {$store->name}."
                ], Response::HTTP_UNAUTHORIZED);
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
                'username' => 'required|string',
                'password' => 'required|string',
            ]);
            $identifier = trim($credentials['username']);
        } else {
            $credentials = $request->validate([
                'email' => 'required|string',
                'password' => 'required|string',
            ]);
            $identifier = trim($credentials['email']);
        }

        // Cari user berdasarkan email atau phone terlebih dahulu (unik secara global)
        $user = User::withoutGlobalScopes()
            ->where('email', $identifier)
            ->orWhere('phone', $identifier)
            ->first();

        // Jika tidak cocok dengan email/phone, cek berdasarkan username.
        // Tolak jika username sama dipakai di >1 toko tanpa store_code agar tidak salah pilih toko.
        if (!$user) {
            $usernameMatches = User::withoutGlobalScopes()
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
            'identifier' => 'required|string',
        ]);

        $identifier = trim($validated['identifier']);
        $genericMessage = 'Jika akun terdaftar, kode OTP reset sandi telah dikirim ke kontak yang terdaftar.';
        $resetToken = Str::random(40);
        $displayTarget = $this->maskContact($identifier);

        // 1. Cari user HANYA berdasarkan email atau phone (unik secara global; username tidak diterima)
        $user = null;
        if (filter_var($identifier, FILTER_VALIDATE_EMAIL)) {
            $user = User::withoutGlobalScopes()
                ->where('email', $identifier)
                ->first();
        } else {
            $cleanedPhone = preg_replace('/[^0-9]/', '', $identifier);
            if ($cleanedPhone !== '' && strlen($cleanedPhone) >= 8) {
                $formattedPhone = $otpService->formatPhoneNumber($identifier);
                $localPhone = str_starts_with($formattedPhone, '62') ? ('0' . substr($formattedPhone, 2)) : $formattedPhone;

                $user = User::withoutGlobalScopes()
                    ->where(function ($q) use ($identifier, $cleanedPhone, $formattedPhone, $localPhone) {
                        $q->where('phone', $identifier)
                          ->orWhere('phone', $cleanedPhone)
                          ->orWhere('phone', $formattedPhone)
                          ->orWhere('phone', $localPhone);
                    })
                    ->first();
            }
        }

        // 2. Jika tidak ditemukan atau tidak punya kontak terdaftar, kembalikan respons generik 200 (cegah account enumeration)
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
        $resetKey = !empty($user->email) ? $user->email : "user:{$user->id}";
        $accountRateKey = "reset_otp_req_count_{$resetKey}";
        $reqCount = (int) Cache::get($accountRateKey, 0);
        if ($reqCount >= self::MAX_RESET_OTP_REQUESTS_PER_ACCOUNT) {
            return response()->json([
                'message' => $genericMessage,
                'reset_token' => $resetToken,
                'target' => $displayTarget,
                'expires_in_seconds' => 900,
            ]);
        }
        Cache::put($accountRateKey, $reqCount + 1, 900);

        // 3. Generate 6 Digit OTP (cryptographically secure)
        $otp = $otpService->generateOtp();

        // 4. Simpan ke database password_reset_tokens (jika memiliki email) dan Cache terikat ke reset_token (15 menit = 900 detik)
        if (!empty($user->email)) {
            DB::table('password_reset_tokens')->updateOrInsert(
                ['email' => $user->email],
                [
                    'token' => Hash::make($otp),
                    'created_at' => now(),
                ]
            );
        }
        Cache::put("reset_otp_{$resetKey}", $otp, 900);
        Cache::put("reset_token_{$resetToken}", $resetKey, 900);
        Cache::put("reset_token_otp_{$resetToken}", $otp, 900);
        Cache::forget("reset_token_attempts_{$resetToken}");

        // 5. Kirim OTP secara nyata melalui OtpVerificationService (WhatsApp jika phone tersedia, atau Email)
        $sent = $otpService->sendOtpToContact(
            (string) $primaryContact,
            $otp,
            'reset sandi',
            $user->name,
            15
        );

        if (!$sent && !empty($user->phone) && !empty($user->email) && $primaryContact === $user->phone) {
            $otpService->sendOtpToContact(
                (string) $user->email,
                $otp,
                'reset sandi',
                $user->name,
                15
            );
        }

        return response()->json([
            'message' => $genericMessage,
            'reset_token' => $resetToken,
            'target' => $displayTarget,
            'expires_in_seconds' => 900,
        ]);
    }

    /**
     * Resolve key reset (email atau user:{id}) HANYA dari reset_token (tanpa fallback email langsung).
     */
    private function resolveResetEmail(Request $request): ?string
    {
        $resetToken = $request->input('reset_token');
        if (is_string($resetToken) && $resetToken !== '') {
            $mappedKey = Cache::get("reset_token_{$resetToken}");
            if ($mappedKey) {
                return (string) $mappedKey;
            }
        }

        return null;
    }

    /**
     * Invalidate OTP reset password untuk reset_token tertentu (dan opsional bersihkan DB token saat reset selesai).
     */
    private function invalidateResetOtp(string $resetKey, ?string $resetToken = null, bool $clearAccountTokens = false): void
    {
        if (!empty($resetToken)) {
            Cache::forget("reset_token_{$resetToken}");
            Cache::forget("reset_token_otp_{$resetToken}");
            Cache::forget("reset_token_attempts_{$resetToken}");
        }

        if ($clearAccountTokens) {
            if (!str_starts_with($resetKey, 'user:')) {
                DB::table('password_reset_tokens')->where('email', $resetKey)->delete();
            }
            Cache::forget("reset_otp_{$resetKey}");
        }
    }

    /**
     * Verifikasi OTP reset password dengan hash_equals() dan batas maksimal 5 kali percobaan gagal
     * yang terikat ketat pada reset_token (sehingga token A tidak bisa mengunci token B).
     * Mengembalikan JsonResponse jika gagal, atau null jika valid.
     */
    private function verifyOrFailResetOtp(string $resetKey, string $otpInput, string $resetToken)
    {
        $attemptsKey = "reset_token_attempts_{$resetToken}";
        $attempts = (int) Cache::get($attemptsKey, 0);

        if ($attempts >= self::MAX_RESET_OTP_ATTEMPTS) {
            $this->invalidateResetOtp($resetKey, $resetToken, false);
            return response()->json([
                'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.'
            ], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $tokenOtp = Cache::get("reset_token_otp_{$resetToken}");
        $cachedOtp = ($tokenOtp !== null && $tokenOtp !== '')
            ? $tokenOtp
            : Cache::get("reset_otp_{$resetKey}");
        $isValid = false;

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

        if (!$isValid) {
            $attempts++;
            Cache::put($attemptsKey, $attempts, 900);

            if ($attempts >= self::MAX_RESET_OTP_ATTEMPTS) {
                $this->invalidateResetOtp($resetKey, $resetToken, false);
                return response()->json([
                    'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.'
                ], Response::HTTP_TOO_MANY_REQUESTS);
            }

            return response()->json([
                'message' => 'Kode OTP salah atau telah kadaluarsa.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return null;
    }

    /**
     * Verifikasi Kode OTP
     */
    public function verifyResetOtp(Request $request)
    {
        $validated = $request->validate([
            'reset_token' => 'required|string',
            'otp' => 'required|string|size:6',
        ]);

        $resetKey = $this->resolveResetEmail($request);
        if (!$resetKey) {
            return response()->json([
                'message' => 'Sesi reset password tidak valid atau telah kedaluwarsa.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $otpInput = trim($validated['otp']);
        $errorResponse = $this->verifyOrFailResetOtp($resetKey, $otpInput, $validated['reset_token']);
        if ($errorResponse) {
            return $errorResponse;
        }

        return response()->json([
            'message' => 'Kode OTP berhasil diverifikasi!',
            'valid' => true
        ]);
    }

    /**
     * Reset Password dengan OTP
     */
    public function resetPassword(Request $request)
    {
        $validated = $request->validate([
            'reset_token' => 'required|string',
            'otp' => 'required|string|size:6',
            'password' => 'required|string|confirmed',
        ]);

        $resetKey = $this->resolveResetEmail($request);
        if (!$resetKey) {
            return response()->json([
                'message' => 'Sesi reset password tidak valid atau telah kedaluwarsa. Mohon minta OTP baru.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $otpInput = trim($validated['otp']);
        $errorResponse = $this->verifyOrFailResetOtp($resetKey, $otpInput, $validated['reset_token']);
        if ($errorResponse) {
            return $errorResponse;
        }

        // Tentukan user terlebih dahulu lalu terapkan kebijakan panjang password sesuai rolenya
        $user = str_starts_with($resetKey, 'user:')
            ? User::withoutGlobalScopes()->find((int) substr($resetKey, 5))
            : User::withoutGlobalScopes()->where('email', $resetKey)->first();
        if (!$user) {
            return response()->json(['message' => 'Akun tidak ditemukan.'], Response::HTTP_NOT_FOUND);
        }

        $minPasswordLength = PasswordPolicy::minLengthForUser($user);
        $request->validate([
            'password' => ['required', 'string', "min:{$minPasswordLength}", 'confirmed'],
        ], [
            'password.min' => "Kata sandi minimal {$minPasswordLength} karakter untuk peran akun Anda.",
        ]);

        $user->password = Hash::make($validated['password']);
        $user->save();

        // Cabut seluruh token Sanctum aktif setelah reset password
        $user->tokens()->delete();

        // Hapus token reset & counter percobaan yang sudah digunakan
        $this->invalidateResetOtp($resetKey, $validated['reset_token'], true);

        return response()->json([
            'message' => 'Password berhasil diperbarui! Silakan login menggunakan password baru Anda.'
        ]);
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
        $request->user()->currentAccessToken()->delete();
        return response()->json(['message' => 'Logout berhasil']);
    }

    public function profile(Request $request)
    {
        return response()->json($request->user()->load(['roles', 'store']));
    }
}
