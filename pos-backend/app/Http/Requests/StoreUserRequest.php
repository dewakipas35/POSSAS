<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;

class StoreUserRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }

    public function rules(): array
    {
        return [
            'name' => 'required|string|max:255',
            'username' => 'nullable|string|max:50',
            'email' => 'nullable|string|email|max:255',
            'phone' => 'nullable|string|max:25',
            'password' => 'required|string|min:4',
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
