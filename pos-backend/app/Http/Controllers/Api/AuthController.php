<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Http\Response;
use App\Models\User;
use OpenApi\Annotations as OA;

class AuthController extends Controller
{
    private const MAX_RESET_OTP_ATTEMPTS = 5;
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

            $token = $user->createToken('auth_token')->plainTextToken;
            $user->load(['roles', 'store']);

            return response()->json([
                'message' => 'Login kasir berhasil',
                'access_token' => $token,
                'token_type' => 'Bearer',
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

        $token = $user->createToken('auth_token')->plainTextToken;
        $user->load(['roles', 'store']);

        return response()->json([
            'message' => 'Login berhasil',
            'access_token' => $token,
            'token_type' => 'Bearer',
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
    public function sendResetOtp(Request $request)
    {
        $validated = $request->validate([
            'identifier' => 'required|string',
        ]);

        $identifier = trim($validated['identifier']);

        // 1. Cari user di database
        $user = User::withoutGlobalScopes()
            ->where('email', $identifier)
            ->orWhere('phone', $identifier)
            ->orWhere('username', $identifier)
            ->first();

        // 2. Jika tidak ditemukan, tolak
        if (!$user) {
            return response()->json([
                'message' => 'Email atau Nomor Handphone tidak ditemukan / belum terdaftar dalam sistem.'
            ], Response::HTTP_NOT_FOUND);
        }

        // 3. Generate 6 Digit OTP (cryptographically secure) & temporary reset token
        $otp = (string) random_int(100000, 999999);
        $resetToken = \Illuminate\Support\Str::random(40);

        // 4. Simpan ke database password_reset_tokens dan Cache (15 menit = 900 detik)
        \Illuminate\Support\Facades\DB::table('password_reset_tokens')->updateOrInsert(
            ['email' => $user->email],
            [
                'token' => \Illuminate\Support\Facades\Hash::make($otp),
                'created_at' => now()
            ]
        );
        \Illuminate\Support\Facades\Cache::put("reset_otp_{$user->email}", $otp, 900);
        \Illuminate\Support\Facades\Cache::put("reset_token_{$resetToken}", $user->email, 900);
        \Illuminate\Support\Facades\Cache::forget("reset_otp_attempts_{$user->email}");

        // 5. Masking kontak untuk privasi (jangan bocorkan raw email saat dicari via username/phone)
        $displayTarget = $this->maskContact($user->phone ?: $user->email);

        return response()->json([
            'message' => "Kode OTP reset sandi telah diterbitkan untuk {$displayTarget}.",
            'reset_token' => $resetToken,
            'target' => $displayTarget,
            'expires_in_seconds' => 900,
            // Untuk mempermudah pengujian lokal / demo:
            'debug_otp' => app()->environment('local') ? $otp : null,
        ]);
    }

    /**
     * Resolve email dari reset_token (Cache 15 menit) atau fallback email langsung
     */
    private function resolveResetEmail(Request $request): ?string
    {
        $resetToken = $request->input('reset_token');
        if (is_string($resetToken) && $resetToken !== '') {
            $mappedEmail = \Illuminate\Support\Facades\Cache::get("reset_token_{$resetToken}");
            if ($mappedEmail) {
                return $mappedEmail;
            }
        }

        $email = $request->input('email');
        return is_string($email) && filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : null;
    }

    /**
     * Invalidate OTP reset password (Cache & DB)
     */
    private function invalidateResetOtp(string $email, ?string $resetToken = null): void
    {
        \Illuminate\Support\Facades\DB::table('password_reset_tokens')->where('email', $email)->delete();
        \Illuminate\Support\Facades\Cache::forget("reset_otp_{$email}");
        if (!empty($resetToken)) {
            \Illuminate\Support\Facades\Cache::forget("reset_token_{$resetToken}");
        }
    }

    /**
     * Verifikasi OTP reset password dengan hash_equals() dan batas maksimal 5 kali percobaan gagal.
     * Mengembalikan JsonResponse jika gagal, atau null jika valid.
     */
    private function verifyOrFailResetOtp(string $email, string $otpInput, ?string $resetToken = null)
    {
        $attemptsKey = "reset_otp_attempts_{$email}";
        $attempts = (int) \Illuminate\Support\Facades\Cache::get($attemptsKey, 0);

        if ($attempts >= self::MAX_RESET_OTP_ATTEMPTS) {
            $this->invalidateResetOtp($email, $resetToken);
            return response()->json([
                'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.'
            ], Response::HTTP_TOO_MANY_REQUESTS);
        }

        $cachedOtp = \Illuminate\Support\Facades\Cache::get("reset_otp_{$email}");
        $isValid = false;

        if ($cachedOtp !== null && $cachedOtp !== '') {
            $isValid = hash_equals((string) $cachedOtp, $otpInput);
        } else {
            $record = \Illuminate\Support\Facades\DB::table('password_reset_tokens')
                ->where('email', $email)
                ->first();

            if (
                $record &&
                !\Carbon\Carbon::parse($record->created_at)->addMinutes(15)->isPast() &&
                \Illuminate\Support\Facades\Hash::check($otpInput, $record->token)
            ) {
                $isValid = true;
            }
        }

        if (!$isValid) {
            $attempts++;
            \Illuminate\Support\Facades\Cache::put($attemptsKey, $attempts, 900);

            if ($attempts >= self::MAX_RESET_OTP_ATTEMPTS) {
                $this->invalidateResetOtp($email, $resetToken);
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
            'reset_token' => 'nullable|string|required_without:email',
            'email' => 'nullable|email|required_without:reset_token',
            'otp' => 'required|string|size:6',
        ]);

        $email = $this->resolveResetEmail($request);
        if (!$email) {
            return response()->json([
                'message' => 'Sesi reset password tidak valid atau telah kedaluwarsa.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $otpInput = trim($validated['otp']);
        $errorResponse = $this->verifyOrFailResetOtp($email, $otpInput, $validated['reset_token'] ?? null);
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
            'reset_token' => 'nullable|string|required_without:email',
            'email' => 'nullable|email|required_without:reset_token',
            'otp' => 'required|string|size:6',
            'password' => 'required|string|min:6|confirmed',
        ]);

        $email = $this->resolveResetEmail($request);
        if (!$email) {
            return response()->json([
                'message' => 'Sesi reset password tidak valid atau telah kedaluwarsa. Mohon minta OTP baru.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $otpInput = trim($validated['otp']);
        $errorResponse = $this->verifyOrFailResetOtp($email, $otpInput, $validated['reset_token'] ?? null);
        if ($errorResponse) {
            return $errorResponse;
        }

        // Perbarui password user
        $user = User::withoutGlobalScopes()->where('email', $email)->first();
        if (!$user) {
            return response()->json(['message' => 'Akun tidak ditemukan.'], Response::HTTP_NOT_FOUND);
        }

        $user->password = \Illuminate\Support\Facades\Hash::make($validated['password']);
        $user->save();

        // Cabut seluruh token Sanctum aktif setelah reset password
        $user->tokens()->delete();

        // Hapus token reset & counter percobaan yang sudah digunakan
        $this->invalidateResetOtp($user->email, $validated['reset_token'] ?? null);
        \Illuminate\Support\Facades\Cache::forget("reset_otp_attempts_{$user->email}");

        return response()->json([
            'message' => 'Password berhasil diperbarui! Silakan login menggunakan password baru Anda.'
        ]);
    }

    private function maskContact(string $contact): string
    {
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
