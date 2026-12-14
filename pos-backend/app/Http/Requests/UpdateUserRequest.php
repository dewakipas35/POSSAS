<?php

namespace App\Http\Requests;

use App\Support\PasswordPolicy;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class UpdateUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        $currentUser = Auth::user();
        if (!$currentUser || !$currentUser->hasAnyRole(['Superadmin', 'Developer'])) {
            return false;
        }

        // Otorisasi target user SEBELUM rules() berjalan untuk mencegah cross-tenant 422 vs 403 oracle
        $routeUser = $this->route('user');
        $targetUser = $routeUser instanceof \App\Models\User
            ? $routeUser
            : ($routeUser !== null && is_scalar($routeUser) ? \App\Models\User::find($routeUser) : null);

        if ($targetUser && !$currentUser->hasRole('Developer')) {
            if (
                $targetUser->hasRole('Developer')
                || empty($currentUser->store_id)
                || (int) $targetUser->store_id !== (int) $currentUser->store_id
            ) {
                return false;
            }

            // Cegah Superadmin mengubah akun Superadmin lain di toko yang sama (hanya diri sendiri atau Developer)
            if ($targetUser->hasRole('Superadmin') && $targetUser->id !== $currentUser->id) {
                return false;
            }
        }

        return true;
    }

    public function rules(): array
    {
        $routeUser = $this->route('user');
        $targetUser = $routeUser instanceof \App\Models\User
            ? $routeUser
            : ($routeUser !== null && is_scalar($routeUser) ? \App\Models\User::find($routeUser) : null);
        $targetUserId = $targetUser?->id ?? (is_object($routeUser) ? $routeUser->id : (is_scalar($routeUser) ? $routeUser : null));
        $isDeveloper = Auth::user()?->hasRole('Developer') ?? false;

        $incomingRoles = $this->input('roles');
        $effectiveRoles = is_array($incomingRoles) && count($incomingRoles) > 0
            ? $incomingRoles
            : ($targetUser ? $targetUser->getRoleNames()->all() : []);
        $isTargetDeveloper = collect($effectiveRoles)
            ->contains(fn ($role) => is_scalar($role) && strtolower((string) $role) === 'developer');

        $rawStoreId = $this->input('store_id');
        $targetStoreId = $isDeveloper
            ? ($isTargetDeveloper
                ? null
                : ($this->exists('store_id')
                    ? ($this->filled('store_id') && is_scalar($rawStoreId) ? (int) $rawStoreId : null)
                    : $targetUser?->store_id))
            : Auth::user()?->store_id;

        $minPasswordLength = PasswordPolicy::minLengthFor($effectiveRoles);

        return [
            'store_id' => ['sometimes', 'nullable', 'integer', 'exists:stores,id'],
            'name' => 'sometimes|required|string|max:255',
            'username' => [
                'nullable',
                'string',
                'max:50',
                Rule::unique('users', 'username')
                    ->ignore($targetUserId)
                    ->where(fn ($q) => !empty($targetStoreId) ? $q->where('store_id', $targetStoreId) : $q->whereNull('store_id')),
            ],
            'email' => ['nullable', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($targetUserId)],
            'phone' => [
                'bail',
                'nullable',
                'string',
                'max:25',
                function ($attribute, $value, $fail) use ($targetUserId) {
                    if (!is_string($value)) {
                        return;
                    }
                    $raw = trim($value);
                    if ($raw === '') {
                        return;
                    }
                    $cleaned = preg_replace('/[^0-9]/', '', $raw);
                    if (strlen($cleaned) < 8 || strlen($cleaned) > 15) {
                        $fail('Nomor HP harus terdiri dari 8 hingga 15 digit angka.');
                        return;
                    }
                    $formatted = app(\App\Services\OtpVerificationService::class)->formatPhoneNumber($raw);
                    $local = str_starts_with($formatted, '62') ? ('0' . substr($formatted, 2)) : $formatted;

                    $exists = \App\Models\User::query()
                        ->whereNull('deleted_at')
                        ->when($targetUserId, fn ($q) => $q->where('id', '!=', $targetUserId))
                        ->where(function ($q) use ($raw, $cleaned, $formatted, $local) {
                            $q->where('phone', $raw)
                              ->orWhere('phone', $cleaned)
                              ->orWhere('phone', $formatted)
                              ->orWhere('phone', $local);
                        })
                        ->exists();

                    if ($exists) {
                        $fail('Nomor HP ini sudah digunakan oleh pengguna lain.');
                    }
                },
            ],
            'otp' => ['nullable', 'string', 'regex:/^[0-9]{6}$/'],
            'current_password' => 'nullable|string|max:128',
            'password' => ['nullable', 'string', "min:{$minPasswordLength}", 'max:128'],
            'roles' => 'sometimes|required|array|min:1',
            'roles.*' => [
                'bail',
                'string',
                'exists:roles,name',
                function ($attribute, $value, $fail) {
                    if (!is_string($value)) {
                        return;
                    }
                    if (strtolower($value) === 'developer' && !Auth::user()?->hasRole('Developer')) {
                        $fail('Hanya Platform Developer yang dapat menetapkan role Developer.');
                    }
                },
            ],
        ];
    }

    public function messages(): array
    {
        return [
            'password.min' => 'Kata sandi minimal :min karakter.',
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $routeUser = $this->route('user');
            $targetUser = $routeUser instanceof \App\Models\User
                ? $routeUser
                : ($routeUser !== null && is_scalar($routeUser) ? \App\Models\User::find($routeUser) : null);

            $rawUsername = $this->input('username');
            $rawEmail = $this->input('email');
            $rawPhone = $this->input('phone');

            $effectiveUsername = $this->exists('username')
                ? (is_scalar($rawUsername) ? trim((string) $rawUsername) : '')
                : trim((string) ($targetUser?->username ?? ''));
            $effectiveEmail = $this->exists('email')
                ? (is_scalar($rawEmail) ? trim((string) $rawEmail) : '')
                : trim((string) ($targetUser?->email ?? ''));
            $effectivePhone = $this->exists('phone')
                ? (is_scalar($rawPhone) ? trim((string) $rawPhone) : '')
                : trim((string) ($targetUser?->phone ?? ''));

            if ($effectiveUsername === '' && $effectiveEmail === '' && $effectivePhone === '') {
                $validator->errors()->add(
                    'username',
                    'Minimal satu identitas login (username, email, atau nomor HP) harus tetap terisi.'
                );
            }

            if (Auth::user()?->hasRole('Developer')) {
                $effectiveRoles = $this->exists('roles') && is_array($this->input('roles'))
                    ? $this->input('roles')
                    : ($targetUser ? $targetUser->getRoleNames()->all() : []);
                $isTargetDeveloper = collect($effectiveRoles)
                    ->contains(fn ($role) => is_scalar($role) && strtolower((string) $role) === 'developer');
                $rawStoreId = $this->input('store_id');
                $effectiveStoreId = $this->exists('store_id')
                    ? ($this->filled('store_id') && is_scalar($rawStoreId) ? (int) $rawStoreId : null)
                    : $targetUser?->store_id;

                if (!$isTargetDeveloper && empty($effectiveStoreId)) {
                    $validator->errors()->add(
                        'store_id',
                        'Toko wajib dipilih untuk pengguna dengan role selain Developer.'
                    );
                }
            }
        });
    }
}
