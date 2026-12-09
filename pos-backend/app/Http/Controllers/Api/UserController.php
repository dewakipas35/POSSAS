<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Http\Requests\StoreUserRequest;
use App\Http\Requests\UpdateUserRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use OpenApi\Annotations as OA;

class UserController extends Controller
{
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
        $query = User::with('roles')->latest();

        // Jika login sebagai Superadmin / Kasir toko tertentu, batasi hanya user toko tersebut
        if (Auth::check() && !empty(Auth::user()->store_id)) {
            $query->where('store_id', Auth::user()->store_id);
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
    public function store(StoreUserRequest $request)
    {
        $validated = $request->validated();
        $isDeveloper = Auth::user()?->hasRole('Developer') ?? false;
        $isTargetDeveloper = collect($validated['roles'] ?? [])
            ->contains(fn ($role) => strtolower((string) $role) === 'developer');

        $storeId = $isDeveloper
            ? ($isTargetDeveloper ? null : ($validated['store_id'] ?? null))
            : Auth::user()?->store_id;

        $username = $validated['username'] ?? explode('@', $validated['email'] ?? 'kasir')[0];
        $email = $validated['email'] ?? ($username . '_' . ($storeId ?: 'dev') . '_' . time() . '@pos.local');

        $user = User::create([
            'store_id' => $storeId,
            'name' => $validated['name'],
            'username' => $username,
            'email' => $email,
            'phone' => $validated['phone'] ?? null,
            'password' => Hash::make($validated['password']),
        ]);

        $user->assignRole($validated['roles']);

        StoreBroadcaster::dispatch(
            $user->store_id,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'users',
            'created',
            $user->id
        );

        return (new UserResource($user->load('roles')))->response()->setStatusCode(Response::HTTP_CREATED);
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
    private function authorizeTargetUser(User $targetUser): void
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
        }
    }

    public function show(User $user)
    {
        $this->authorizeTargetUser($user);

        // Diperbarui: Memastikan relasi roles selalu dimuat
        return new UserResource($user->load('roles'));
    }

    /**
     * Minta Kode OTP untuk Perubahan Kontak Superadmin
     */
    public function requestContactOtp(Request $request)
    {
        $user = Auth::user();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 401);
        }

        $otp = (string) random_int(100000, 999999);
        \Illuminate\Support\Facades\Cache::put("update_contact_otp_{$user->id}", $otp, 600);

        $contact = $user->phone ?: $user->email;
        $maskedTarget = $this->maskContact($contact);

        return response()->json([
            'message' => "Kode OTP verifikasi telah diterbitkan untuk {$maskedTarget}.",
            'target' => $maskedTarget,
            'expires_in_seconds' => 600,
            'debug_otp' => app()->environment('local') ? $otp : null,
        ]);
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
    public function update(UpdateUserRequest $request, User $user)
    {
        $this->authorizeTargetUser($user);

        $validated = $request->validated();
        $currentUser = Auth::user();

        $isSuperadminOrSelf = ($user->hasRole('Superadmin') || $user->id === $currentUser->id);

        // 1. Cegah Superadmin menurunkan/mencabut role Superadmin milik dirinya sendiri
        if (
            $user->id === $currentUser->id
            && $currentUser->hasRole('Superadmin')
            && isset($validated['roles'])
        ) {
            $keepsSuperadminRole = collect($validated['roles'])
                ->contains(fn ($role) => strtolower((string) $role) === 'superadmin');

            if (!$keepsSuperadminRole) {
                return response()->json([
                    'message' => 'Superadmin tidak dapat menurunkan atau mencabut role Superadmin milik dirinya sendiri.',
                    'errors' => ['roles' => ['Anda tidak dapat menghapus role Superadmin dari akun Anda sendiri.']],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        // 2. Verifikasi Password Lama khusus Superadmin / akun sendiri SEBELUM mutasi profil atau konsumsi OTP
        if (!empty($validated['password']) && $isSuperadminOrSelf) {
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

        // 3. Cek apakah target adalah Superadmin / Akun Pemilik Sendiri dan mengubah/mengosongkan Email / Phone
        $isEmailChanging = array_key_exists('email', $validated) && (($validated['email'] ?? '') !== ($user->email ?? ''));
        $isPhoneChanging = array_key_exists('phone', $validated) && (($validated['phone'] ?? '') !== ($user->phone ?? ''));
        $requiresOtp = $isSuperadminOrSelf && ($isEmailChanging || $isPhoneChanging);

        if ($requiresOtp) {
            $otp = $request->input('otp');
            $cachedOtp = \Illuminate\Support\Facades\Cache::get("update_contact_otp_{$currentUser->id}");

            if (!$cachedOtp || $cachedOtp !== trim((string) ($otp ?? ''))) {
                return response()->json([
                    'message' => 'Perubahan Email atau No. HP akun Pemilik Toko (Superadmin) memerlukan verifikasi kode OTP.',
                    'requires_otp' => true,
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
        }

        // 4. Jalankan seluruh perubahan profil, password, store_id, dan role secara atomik dalam DB::transaction
        DB::transaction(function () use ($user, $validated, $currentUser) {
            $updateData = ['name' => $validated['name']];
            if (array_key_exists('username', $validated)) {
                $updateData['username'] = $validated['username'];
            }
            if (array_key_exists('email', $validated)) {
                $trimmedEmail = trim((string) ($validated['email'] ?? ''));
                $updateData['email'] = $trimmedEmail !== '' ? $trimmedEmail : null;
            }
            if (array_key_exists('phone', $validated)) {
                $trimmedPhone = trim((string) ($validated['phone'] ?? ''));
                $updateData['phone'] = $trimmedPhone !== '' ? $trimmedPhone : null;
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
        });

        // Hapus OTP hanya setelah seluruh transaksi berhasil commit
        if ($requiresOtp) {
            \Illuminate\Support\Facades\Cache::forget("update_contact_otp_{$currentUser->id}");
        }

        StoreBroadcaster::dispatch(
            $user->store_id,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'users',
            'updated',
            $user->id
        );

        return new UserResource($user->load('roles'));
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
        $this->authorizeTargetUser($user);

        // Dipertahankan: Logika keamanan Anda untuk mencegah hapus diri sendiri sudah sangat bagus
        if (Auth::id() === $user->id) {
            return response()->json(['message' => 'Anda tidak bisa menghapus akun Anda sendiri.'], 403);
        }

        $storeId = $user->store_id;
        $userId = $user->id;
        $user->delete();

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
