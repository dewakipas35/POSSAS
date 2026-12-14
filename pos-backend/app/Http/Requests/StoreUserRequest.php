<?php

namespace App\Http\Requests;

use App\Support\PasswordPolicy;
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
        $incomingRoles = is_array($this->input('roles')) ? $this->input('roles') : [];
        $isTargetDeveloper = collect($incomingRoles)
            ->contains(fn ($role) => is_scalar($role) && strtolower((string) $role) === 'developer');
        $rawStoreId = $this->input('store_id');
        $targetStoreId = $isDeveloper
            ? ($isTargetDeveloper ? null : ($this->filled('store_id') && is_scalar($rawStoreId) ? (int) $rawStoreId : null))
            : Auth::user()?->store_id;

        $minPasswordLength = PasswordPolicy::minLengthFor($incomingRoles);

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
            'phone' => [
                'bail',
                'nullable',
                'string',
                'max:25',
                function ($attribute, $value, $fail) {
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
            'password' => ['required', 'string', "min:{$minPasswordLength}", 'max:128'],
            'roles' => 'required|array|min:1',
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
            $rawUsername = $this->input('username');
            $rawEmail = $this->input('email');
            $rawPhone = $this->input('phone');

            $username = is_scalar($rawUsername) ? trim((string) $rawUsername) : '';
            $email = is_scalar($rawEmail) ? trim((string) $rawEmail) : '';
            $phone = is_scalar($rawPhone) ? trim((string) $rawPhone) : '';

            if ($username === '' && $email === '' && $phone === '') {
                $validator->errors()->add(
                    'username',
                    'Minimal satu identitas login (username, email, atau nomor HP) wajib diisi.'
                );
            }

            if (Auth::user()?->hasRole('Developer')) {
                $roles = is_array($this->input('roles')) ? $this->input('roles') : [];
                $isTargetDeveloper = collect($roles)
                    ->contains(fn ($role) => is_scalar($role) && strtolower((string) $role) === 'developer');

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
