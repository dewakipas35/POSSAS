<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreUserRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false;
    }

    public function rules(): array
    {
        $isDeveloper = Auth::user()?->hasRole('Developer') ?? false;
        $targetStoreId = $isDeveloper
            ? ($this->filled('store_id') ? (int) $this->input('store_id') : null)
            : Auth::user()?->store_id;

        $incomingRoles = is_array($this->input('roles')) ? $this->input('roles') : [];
        $isPrivilegedRole = collect($incomingRoles)->contains(
            fn ($role) => in_array(strtolower((string) $role), ['superadmin', 'developer'], true)
        );
        $minPasswordLength = $isPrivilegedRole ? 8 : 6;

        return [
            'store_id' => ['nullable', 'integer', 'exists:stores,id'],
            'name' => 'required|string|max:255',
            'username' => [
                'nullable',
                'string',
                'max:50',
                Rule::unique('users', 'username')->where(
                    fn ($q) => !empty($targetStoreId) ? $q->where('store_id', $targetStoreId) : $q->whereNull('store_id')
                ),
            ],
            'email' => ['nullable', 'string', 'email', 'max:255', Rule::unique('users', 'email')],
            'phone' => ['nullable', 'string', 'max:25', Rule::unique('users', 'phone')],
            'password' => ['required', 'string', "min:{$minPasswordLength}"],
            'roles' => 'required|array|min:1',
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
            $username = trim((string) ($this->input('username') ?? ''));
            $email = trim((string) ($this->input('email') ?? ''));
            $phone = trim((string) ($this->input('phone') ?? ''));

            if ($username === '' && $email === '' && $phone === '') {
                $validator->errors()->add(
                    'username',
                    'Minimal satu identitas login (username, email, atau nomor HP) wajib diisi.'
                );
            }

            if (Auth::user()?->hasRole('Developer')) {
                $roles = is_array($this->input('roles')) ? $this->input('roles') : [];
                $isTargetDeveloper = collect($roles)
                    ->contains(fn ($role) => strtolower((string) $role) === 'developer');

                if (!$isTargetDeveloper && !$this->filled('store_id')) {
                    $validator->errors()->add(
                        'store_id',
                        'Toko wajib dipilih untuk pengguna dengan role selain Developer.'
                    );
                }
            }
        });
    }
}
