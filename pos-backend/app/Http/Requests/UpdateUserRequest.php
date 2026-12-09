<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class UpdateUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false;
    }

    public function rules(): array
    {
        $routeUser = $this->route('user');
        $targetUser = $routeUser instanceof \App\Models\User
            ? $routeUser
            : ($routeUser !== null ? \App\Models\User::find($routeUser) : null);
        $targetUserId = $targetUser?->id ?? (is_object($routeUser) ? $routeUser->id : $routeUser);
        $isDeveloper = Auth::user()?->hasRole('Developer') ?? false;
        $targetStoreId = $isDeveloper
            ? ($this->exists('store_id')
                ? ($this->filled('store_id') ? (int) $this->input('store_id') : null)
                : $targetUser?->store_id)
            : Auth::user()?->store_id;

        $incomingRoles = $this->input('roles');
        $effectiveRoles = is_array($incomingRoles) && count($incomingRoles) > 0
            ? $incomingRoles
            : ($targetUser ? $targetUser->getRoleNames()->all() : []);
        $isPrivilegedRole = collect($effectiveRoles)->contains(
            fn ($role) => in_array(strtolower((string) $role), ['superadmin', 'developer'], true)
        );
        $minPasswordLength = $isPrivilegedRole ? 8 : 6;

        return [
            'store_id' => ['sometimes', 'nullable', 'integer', 'exists:stores,id'],
            'name' => 'required|string|max:255',
            'username' => [
                'nullable',
                'string',
                'max:50',
                Rule::unique('users', 'username')
                    ->ignore($targetUserId)
                    ->where(fn ($q) => !empty($targetStoreId) ? $q->where('store_id', $targetStoreId) : $q->whereNull('store_id')),
            ],
            'email' => ['nullable', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($targetUserId)],
            'phone' => ['nullable', 'string', 'max:25', Rule::unique('users', 'phone')->ignore($targetUserId)],
            'otp' => 'nullable|string|size:6',
            'current_password' => 'nullable|string',
            'password' => ['nullable', 'string', "min:{$minPasswordLength}"],
            'roles' => 'sometimes|required|array|min:1',
            'roles.*' => [
                'string',
                'exists:roles,name',
                function ($attribute, $value, $fail) {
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
                : ($routeUser !== null ? \App\Models\User::find($routeUser) : null);

            $effectiveUsername = $this->exists('username')
                ? trim((string) ($this->input('username') ?? ''))
                : trim((string) ($targetUser?->username ?? ''));
            $effectiveEmail = $this->exists('email')
                ? trim((string) ($this->input('email') ?? ''))
                : trim((string) ($targetUser?->email ?? ''));
            $effectivePhone = $this->exists('phone')
                ? trim((string) ($this->input('phone') ?? ''))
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
                    ->contains(fn ($role) => strtolower((string) $role) === 'developer');
                $effectiveStoreId = $this->exists('store_id')
                    ? ($this->filled('store_id') ? (int) $this->input('store_id') : null)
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
