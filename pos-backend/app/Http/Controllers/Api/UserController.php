<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Http\Requests\StoreUserRequest;
use App\Http\Requests\UpdateUserRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\OtpVerificationService;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use OpenApi\Annotations as OA;

class UserController extends Controller
{
    private const MAX_CONTACT_OTP_ATTEMPTS = 5;

    /**
     * @OA\Get(
     *     path="/api/users",
     *     summary="Get list of users",
     *     tags={"Users"},
     *     security={{"bearerAuth":{}}},
     *     @OA\Response(
     *         response=200,
     *         description="Successful operation"
     *     )
     * )
     */
    public function index()
    {
        $currentUser = Auth::user();
        if (!$currentUser) {
            abort(401, 'Unauthorized');
        }

        $query = User::with(['roles', 'store:id,name,code'])->latest();

        // Fail-closed: non-Developer wajib memiliki store_id dan hanya boleh melihat user tokonya sendiri
        if (!$currentUser->hasRole('Developer')) {
            if (empty($currentUser->store_id)) {
                abort(403, 'Akun Anda tidak terikat dengan toko manapun.');
            }
            $query->where('store_id', $currentUser->store_id);
        }

        return UserResource::collection($query->get());
    }

    /**
     * @OA\Post(
     *     path="/api/users",
     *     summary="Create a new user",
     *     tags={"Users"},
     *     security={{"bearerAuth":{}}},
     *     @OA\RequestBody(
     *         required=true,
     *         @OA\JsonContent(
     *             @OA\Property(property="name", type="string", example="John Doe"),
     *             @OA\Property(property="email", type="string", format="email", example="john@example.com"),
     *             @OA\Property(property="password", type="string", format="password", example="password123"),
     *             @OA\Property(property="roles", type="array", @OA\Items(type="string", example="cashier"))
     *         )
     *     ),
     *     @OA\Response(
     *         response=201,
     *         description="User created successfully"
     *     )
     * )
     */
    public function store(StoreUserRequest $request, OtpVerificationService $otpService)
    {
        $validated = $request->validated();
        $isDeveloper = Auth::user()?->hasRole('Developer') ?? false;
        $isTargetDeveloper = collect($validated['roles'] ?? [])
            ->contains(fn ($role) => strtolower((string) $role) === 'developer');

        $storeId = $isDeveloper
            ? ($isTargetDeveloper ? null : ($validated['store_id'] ?? null))
            : Auth::user()?->store_id;

        $emailInput = trim((string) ($validated['email'] ?? ''));
        $email = $emailInput !== '' ? $emailInput : null;
        $phoneInput = trim((string) ($validated['phone'] ?? ''));
        $phone = $phoneInput !== '' ? $otpService->formatPhoneNumber($phoneInput) : null;

        $rawUsername = trim((string) ($validated['username'] ?? ''));
        if ($rawUsername !== '') {
            $username = $rawUsername;
        } else {
            $baseCandidate = $email !== null ? explode('@', $email)[0] : 'kasir';
            $baseCandidate = preg_replace('/[^A-Za-z0-9._-]/', '', $baseCandidate);
            if ($baseCandidate === '') {
                $baseCandidate = 'kasir';
            }
            $username = $this->generateUniqueUsername(substr($baseCandidate, 0, 40), $storeId !== null ? (int) $storeId : null);
        }

        $user = DB::transaction(function () use ($storeId, $validated, $username, $email, $phone) {
            $createdUser = User::create([
                'store_id' => $storeId,
                'name' => $validated['name'],
                'username' => $username,
                'email' => $email,
                'phone' => $phone,
                'password' => Hash::make($validated['password']),
            ]);

            $createdUser->assignRole($validated['roles']);

            return $createdUser;
        });

        StoreBroadcaster::dispatch(
            $user->store_id,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'users',
            'created',
            $user->id
        );

        return (new UserResource($user->load(['roles', 'store:id,name,code'])))->response()->setStatusCode(Response::HTTP_CREATED);
    }

    private function generateUniqueUsername(string $base, ?int $storeId): string
    {
        $candidate = $base;
        $counter = 1;

        while ($this->usernameExistsInStore($candidate, $storeId)) {
            $suffix = $counter <= 50 ? (string) $counter : strtolower(Str::random(5));
            $maxBaseLen = max(1, 50 - strlen($suffix) - 1);
            $candidate = substr($base, 0, $maxBaseLen) . '_' . $suffix;
            $counter++;
        }

        return $candidate;
    }

    private function usernameExistsInStore(string $username, ?int $storeId): bool
    {
        return User::withoutGlobalScopes()
            ->withTrashed()
            ->where('username', $username)
            ->when(
                $storeId !== null,
                fn ($q) => $q->where('store_id', $storeId),
                fn ($q) => $q->whereNull('store_id')
            )
            ->exists();
    }

    /**
     * @OA\Get(
     *     path="/api/users/{id}",
     *     summary="Get a specific user",
     *     tags={"Users"},
     *     security={{"bearerAuth":{}}},
     *     @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     *     @OA\Response(
     *         response=200,
     *         description="Successful operation"
     *     )
     * )
     */
    private function authorizeTargetUser(User $targetUser, bool $forMutation = false): void
    {
        $currentUser = Auth::user();
        if (!$currentUser) {
            abort(401, 'Unauthorized');
        }

        if (!$currentUser->hasRole('Developer')) {
            if (
                $targetUser->hasRole('Developer') ||
                empty($currentUser->store_id) ||
                (int) $targetUser->store_id !== (int) $currentUser->store_id
            ) {
                abort(403, 'Anda tidak memiliki izin mengakses akun ini.');
            }

            // Cegah Superadmin mengubah atau menghapus akun Superadmin lain di toko yang sama (anti peer takeover)
            if ($forMutation && $targetUser->hasRole('Superadmin') && $targetUser->id !== $currentUser->id) {
                abort(403, 'Hanya Platform Developer atau pemilik akun sendiri yang dapat mengubah atau menghapus akun Superadmin.');
            }
        }
    }

    public function show(User $user)
    {
        $this->authorizeTargetUser($user);

        // Memastikan relasi roles & store selalu dimuat
        return new UserResource($user->load(['roles', 'store:id,name,code']));
    }

    /**
     * Minta Kode OTP untuk Perubahan Kontak Superadmin / Developer
     */
    public function requestContactOtp(Request $request, OtpVerificationService $otpService)
    {
        $user = Auth::user();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 401);
        }

        $trimmedPhone = trim((string) ($user->phone ?? ''));
        $trimmedEmail = trim((string) ($user->email ?? ''));
        $contact = $trimmedPhone !== '' ? $trimmedPhone : $trimmedEmail;
        if ($contact === '') {
            return response()->json([
                'message' => 'Akun Anda belum memiliki nomor HP atau email terdaftar untuk menerima kode OTP verifikasi.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return Cache::lock("otp_lock_contact_{$user->id}", 25)
            ->betweenBlockedAttemptsSleepFor(50)
            ->block(10, function () use ($user, $contact, $trimmedPhone, $trimmedEmail, $otpService) {
                $cooldownKey = "update_contact_otp_cooldown_{$user->id}";
                if (!Cache::add($cooldownKey, true, 60)) {
                    return response()->json([
                        'message' => 'Harap tunggu 60 detik sebelum meminta kode OTP baru.',
                    ], Response::HTTP_TOO_MANY_REQUESTS);
                }

                $otp = $otpService->generateOtp();
                $sentContact = $contact;
                $sent = $otpService->sendOtpToContact(
                    $sentContact,
                    $otp,
                    'perubahan kontak akun',
                    $user->name,
                    10
                );

                if (!$sent && $trimmedPhone !== '' && $trimmedEmail !== '' && $sentContact === $trimmedPhone) {
                    $sentContact = $trimmedEmail;
                    $sent = $otpService->sendOtpToContact(
                        $sentContact,
                        $otp,
                        'perubahan kontak akun',
                        $user->name,
                        10
                    );
                }

                if (!$sent) {
                    Cache::forget($cooldownKey);

                    return response()->json([
                        'message' => 'Gagal mengirim kode OTP verifikasi ke kontak terdaftar. Silakan coba lagi atau periksa konfigurasi layanan pengiriman.',
                    ], Response::HTTP_SERVICE_UNAVAILABLE);
                }

                Cache::put("update_contact_otp_{$user->id}", $otp, 600);
                Cache::forget("update_contact_otp_attempts_{$user->id}");

                $maskedTarget = $this->maskContact($sentContact);

                return response()->json([
                    'message' => "Kode OTP verifikasi telah dikirim ke {$maskedTarget}.",
                    'target' => $maskedTarget,
                    'expires_in_seconds' => 600,
                    'resend_cooldown_seconds' => 60,
                ]);
            });
    }

    /**
     * @OA\Put(
     *     path="/api/users/{id}",
     *     summary="Update a specific user",
     *     tags={"Users"},
     *     security={{"bearerAuth":{}}},
     *     @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     *     @OA\RequestBody(
     *         required=true,
     *         @OA\JsonContent(
     *             @OA\Property(property="name", type="string", example="John Doe"),
     *             @OA\Property(property="email", type="string", format="email", example="john@example.com"),
     *             @OA\Property(property="password", type="string", format="password", example="newpassword123"),
     *             @OA\Property(property="roles", type="array", @OA\Items(type="string", example="admin"))
     *         )
     *     ),
     *     @OA\Response(
     *         response=200,
     *         description="User updated successfully"
     *     )
     * )
     */
    public function update(UpdateUserRequest $request, User $user, OtpVerificationService $otpService)
    {
        $this->authorizeTargetUser($user, true);

        $validated = $request->validated();
        $currentUser = Auth::user();

        $isDeveloperEditingOther = $currentUser->hasRole('Developer') && $user->id !== $currentUser->id;
        $isSuperadminOrSelf = ($user->hasRole('Superadmin') || $user->id === $currentUser->id);
        $requiresSensitiveVerification = !$isDeveloperEditingOther && $isSuperadminOrSelf;

        // 1. Cegah Superadmin/Developer menurunkan atau mencabut role hak istimewanya sendiri
        if ($user->id === $currentUser->id && isset($validated['roles'])) {
            if ($currentUser->hasRole('Superadmin')) {
                $keepsSuperadminRole = collect($validated['roles'])
                    ->contains(fn ($role) => strtolower((string) $role) === 'superadmin');

                if (!$keepsSuperadminRole) {
                    return response()->json([
                        'message' => 'Superadmin tidak dapat menurunkan atau mencabut role Superadmin milik dirinya sendiri.',
                        'errors' => ['roles' => ['Anda tidak dapat menghapus role Superadmin dari akun Anda sendiri.']],
                    ], Response::HTTP_UNPROCESSABLE_ENTITY);
                }
            }

            if ($currentUser->hasRole('Developer')) {
                $keepsDeveloperRole = collect($validated['roles'])
                    ->contains(fn ($role) => strtolower((string) $role) === 'developer');

                if (!$keepsDeveloperRole) {
                    return response()->json([
                        'message' => 'Developer tidak dapat menurunkan atau mencabut role Developer milik dirinya sendiri.',
                        'errors' => ['roles' => ['Anda tidak dapat menghapus role Developer dari akun Anda sendiri.']],
                    ], Response::HTTP_UNPROCESSABLE_ENTITY);
                }
            }
        }

        // 2. Verifikasi Password Lama khusus Superadmin / akun sendiri (kecuali Developer mengedit akun lain)
        if (!empty($validated['password']) && $requiresSensitiveVerification) {
            if (empty($validated['current_password'])) {
                return response()->json([
                    'message' => 'Mohon masukkan Password Lama untuk mengubah kata sandi akun Superadmin.',
                    'errors' => ['current_password' => ['Password Lama wajib diisi.']],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            if (!Hash::check($validated['current_password'], $user->password)) {
                return response()->json([
                    'message' => 'Password Lama yang Anda masukkan salah.',
                    'errors' => ['current_password' => ['Password Lama salah.']],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        // 3. Cek apakah target memerlukan verifikasi OTP untuk perubahan/penghapusan Email atau Phone
        $isEmailChanging = array_key_exists('email', $validated)
            && (trim((string) ($validated['email'] ?? '')) !== trim((string) ($user->email ?? '')));
        $currentRawPhone = trim((string) ($user->phone ?? ''));
        $currentNormalizedPhone = $currentRawPhone !== '' ? $otpService->formatPhoneNumber($currentRawPhone) : '';
        $incomingNormalizedPhone = '';
        if (array_key_exists('phone', $validated)) {
            $trimmedPhoneInput = trim((string) ($validated['phone'] ?? ''));
            $incomingNormalizedPhone = $trimmedPhoneInput !== '' ? $otpService->formatPhoneNumber($trimmedPhoneInput) : '';
        }
        $isPhoneChanging = array_key_exists('phone', $validated)
            && ($incomingNormalizedPhone !== $currentNormalizedPhone);
        $requiresOtp = $requiresSensitiveVerification && ($isEmailChanging || $isPhoneChanging);

        // Jika akun sama sekali belum punya email maupun phone (cegah deadlock OTP), izinkan binding awal via current_password
        $hasExistingContact = trim((string) ($user->email ?? '')) !== ''
            || $currentRawPhone !== '';
        if ($requiresOtp && !$hasExistingContact) {
            if (empty($validated['current_password'])) {
                return response()->json([
                    'message' => 'Karena akun belum memiliki email atau nomor HP terdaftar, masukkan Password Lama untuk menambahkan kontak pertama kali.',
                    'errors' => ['current_password' => ['Password Lama wajib diisi.']],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            if (!Hash::check($validated['current_password'], $user->password)) {
                return response()->json([
                    'message' => 'Password Lama yang Anda masukkan salah.',
                    'errors' => ['current_password' => ['Password Lama salah.']],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            $requiresOtp = false;
        }

        $otpCacheKey = "update_contact_otp_{$currentUser->id}";
        $otpAttemptsKey = "update_contact_otp_attempts_{$currentUser->id}";

        $persistUserUpdate = function () use ($user, $validated, $currentUser, $otpService) {
            DB::transaction(function () use ($user, $validated, $currentUser, $otpService) {
                $oldRoles = $user->getRoleNames()->map(fn ($r) => strtolower((string) $r))->sort()->values()->all();
                $oldStoreId = $user->store_id;
                $oldEmail = trim((string) ($user->email ?? ''));
                $oldRawPhone = trim((string) ($user->phone ?? ''));
                $oldNormalizedPhone = $oldRawPhone !== '' ? $otpService->formatPhoneNumber($oldRawPhone) : '';

                $updateData = [];
                if (array_key_exists('name', $validated)) {
                    $updateData['name'] = $validated['name'];
                }
                if (array_key_exists('username', $validated)) {
                    $trimmedUsername = trim((string) ($validated['username'] ?? ''));
                    $updateData['username'] = $trimmedUsername !== '' ? $trimmedUsername : null;
                }
                if (array_key_exists('email', $validated)) {
                    $trimmedEmail = trim((string) ($validated['email'] ?? ''));
                    $updateData['email'] = $trimmedEmail !== '' ? $trimmedEmail : null;
                }
                if (array_key_exists('phone', $validated)) {
                    $trimmedPhone = trim((string) ($validated['phone'] ?? ''));
                    $updateData['phone'] = $trimmedPhone !== '' ? $otpService->formatPhoneNumber($trimmedPhone) : null;
                }
                if (!empty($validated['password'])) {
                    $updateData['password'] = Hash::make($validated['password']);
                }

                if ($currentUser->hasRole('Developer')) {
                    $effectiveRoles = !empty($validated['roles'])
                        ? $validated['roles']
                        : $user->getRoleNames()->all();
                    $isTargetDeveloper = collect($effectiveRoles)
                        ->contains(fn ($role) => strtolower((string) $role) === 'developer');

                    if ($isTargetDeveloper) {
                        $updateData['store_id'] = null;
                    } elseif (array_key_exists('store_id', $validated)) {
                        $updateData['store_id'] = $validated['store_id'];
                    }
                } else {
                    $updateData['store_id'] = $currentUser->store_id;
                }

                $user->update($updateData);

                if (!empty($validated['roles'])) {
                    $user->syncRoles($validated['roles']);
                }

                $newRoles = !empty($validated['roles'])
                    ? collect($validated['roles'])->map(fn ($r) => strtolower((string) $r))->sort()->values()->all()
                    : $oldRoles;
                $rolesChanged = $newRoles !== $oldRoles;
                $storeChanged = $user->store_id !== $oldStoreId;
                $newRawPhone = trim((string) ($user->phone ?? ''));
                $newNormalizedPhone = $newRawPhone !== '' ? $otpService->formatPhoneNumber($newRawPhone) : '';
                $contactChanged = (trim((string) ($user->email ?? '')) !== $oldEmail)
                    || ($newNormalizedPhone !== $oldNormalizedPhone);
                $passwordChanged = !empty($validated['password']);

                // Cabut token Sanctum lama setiap kali password, role, toko, atau kontak berubah
                if ($rolesChanged || $storeChanged) {
                    $user->tokens()->delete();
                } elseif ($passwordChanged || $contactChanged) {
                    if ($user->id === $currentUser->id) {
                        $currentToken = $currentUser->currentAccessToken();
                        $currentTokenId = $currentToken instanceof \Laravel\Sanctum\PersonalAccessToken
                            ? $currentToken->id
                            : null;
                        $user->tokens()
                            ->when($currentTokenId, fn ($q) => $q->where('id', '!=', $currentTokenId))
                            ->delete();
                    } else {
                        $user->tokens()->delete();
                    }
                }
            });
        };

        if ($requiresOtp) {
            $rawOtp = $request->input('otp');
            $otpInput = is_scalar($rawOtp) ? trim((string) $rawOtp) : '';

            // Jika OTP belum dikirimkan oleh client, beri sinyal agar UI membuka modal OTP tanpa membakar percobaan
            if ($otpInput === '') {
                return response()->json([
                    'message' => 'Perubahan Email atau No. HP akun Pemilik Toko (Superadmin) memerlukan verifikasi kode OTP.',
                    'requires_otp' => true,
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $otpErrorResponse = Cache::lock("otp_lock_contact_{$currentUser->id}", 25)
                ->betweenBlockedAttemptsSleepFor(50)
                ->block(10, function () use ($otpCacheKey, $otpAttemptsKey, $otpInput, $persistUserUpdate) {
                    // 1. Jika sudah terkunci oleh 5 percobaan gagal sebelumnya, langsung tolak 429
                    if ((int) Cache::get($otpAttemptsKey, 0) >= self::MAX_CONTACT_OTP_ATTEMPTS) {
                        Cache::forget($otpCacheKey);

                        return response()->json([
                            'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.',
                            'requires_otp' => true,
                        ], Response::HTTP_TOO_MANY_REQUESTS);
                    }

                    $cachedOtp = Cache::get($otpCacheKey);
                    if (!$cachedOtp) {
                        return response()->json([
                            'message' => 'Kode OTP verifikasi salah atau telah kedaluwarsa.',
                            'requires_otp' => true,
                        ], Response::HTTP_UNPROCESSABLE_ENTITY);
                    }

                    // 2. Naikkan counter percobaan secara atomik SEBELUM membandingkan OTP
                    Cache::add($otpAttemptsKey, 0, 600);
                    $attempts = Cache::increment($otpAttemptsKey);
                    if ($attempts === false) {
                        Cache::put($otpAttemptsKey, 1, 600);
                        $attempts = 1;
                    }
                    $attempts = (int) $attempts;

                    if ($attempts > self::MAX_CONTACT_OTP_ATTEMPTS) {
                        Cache::forget($otpCacheKey);

                        return response()->json([
                            'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.',
                            'requires_otp' => true,
                        ], Response::HTTP_TOO_MANY_REQUESTS);
                    }

                    // 3. Bandingkan OTP hanya saat $attempts <= MAX_CONTACT_OTP_ATTEMPTS
                    if (!hash_equals((string) $cachedOtp, $otpInput)) {
                        if ($attempts >= self::MAX_CONTACT_OTP_ATTEMPTS) {
                            // Hapus OTP tetapi pertahankan counter percobaan hingga TTL habis agar tebakan paralel lanjutan tetap 429
                            Cache::forget($otpCacheKey);

                            return response()->json([
                                'message' => 'Terlalu banyak percobaan OTP yang salah. Kode OTP telah dinonaktifkan, silakan minta kode baru.',
                                'requires_otp' => true,
                            ], Response::HTTP_TOO_MANY_REQUESTS);
                        }

                        return response()->json([
                            'message' => 'Kode OTP verifikasi salah atau telah kedaluwarsa.',
                            'requires_otp' => true,
                        ], Response::HTTP_UNPROCESSABLE_ENTITY);
                    }

                    // 4. OTP valid: jalankan transaksi update dan hanguskan OTP secara atomik dalam lock yang sama
                    $persistUserUpdate();
                    Cache::forget($otpCacheKey);
                    Cache::forget($otpAttemptsKey);

                    return null;
                });

            if ($otpErrorResponse) {
                return $otpErrorResponse;
            }
        } else {
            // 4. Jalankan seluruh perubahan profil, password, store_id, role, dan pencabutan token secara atomik
            $persistUserUpdate();
        }

        StoreBroadcaster::dispatch(
            $user->store_id,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'users',
            'updated',
            $user->id
        );

        return new UserResource($user->load(['roles', 'store:id,name,code']));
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

    /**
     * @OA\Delete(
     *     path="/api/users/{id}",
     *     summary="Delete a specific user",
     *     tags={"Users"},
     *     security={{"bearerAuth":{}}},
     *     @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     *     @OA\Response(
     *         response=204,
     *         description="User deleted successfully"
     *     )
     * )
     */
    public function destroy(User $user)
    {
        $this->authorizeTargetUser($user, true);

        // Dipertahankan: Logika keamanan Anda untuk mencegah hapus diri sendiri sudah sangat bagus
        if (Auth::id() === $user->id) {
            return response()->json(['message' => 'Anda tidak bisa menghapus akun Anda sendiri.'], 403);
        }

        $storeId = $user->store_id;
        $userId = $user->id;
        $hasOpenSession = false;

        DB::transaction(function () use ($user, &$hasOpenSession) {
            if ($user->cashierSessions()->where('status', 'open')->lockForUpdate()->exists()) {
                $hasOpenSession = true;
                return;
            }

            // Cabut seluruh token Sanctum aktif sebelum soft-delete agar sesi langsung berakhir
            $user->tokens()->delete();
            $user->delete();
        });

        if ($hasOpenSession) {
            return response()->json([
                'message' => 'Tidak dapat menghapus pengguna yang masih memiliki sesi kasir aktif (terbuka). Tutup sesi kasir terlebih dahulu.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'users',
            'deleted',
            $userId
        );

        return response()->noContent();
    }
}
