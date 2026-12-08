<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class UpdateUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }

    public function rules(): array
    {
        $routeUser = $this->route('user');
        $targetUserId = is_object($routeUser) ? $routeUser->id : $routeUser;
        $targetStoreId = is_object($routeUser)
            ? ($routeUser->store_id ?? Auth::user()?->store_id)
            : Auth::user()?->store_id;

        return [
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
            'phone' => 'nullable|string|max:25',
            'otp' => 'nullable|string|size:6',
            'current_password' => 'nullable|string',
            'password' => 'nullable|string|min:4',
            'roles' => 'required|array',
            'roles.*' => [
                'string',
                'exists:roles,name',
                function ($attribute, $value, $fail) {
                    if (strtolower($value) === 'developer' && !Auth::user()->hasRole('Developer')) {
                        $fail('Hanya Platform Developer yang dapat menetapkan role Developer.');
                    }
                },
            ],
        ];
    }
}
