<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreAccountRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false;
    }

    public function rules(): array
    {
        return [
            'name' => 'required|string|max:255',
            'type' => ['required', Rule::in(['Aset', 'Liabilitas', 'Ekuitas', 'Pendapatan', 'Biaya'])],
            'account_number' => 'nullable|string|max:50',
        ];
    }
}
