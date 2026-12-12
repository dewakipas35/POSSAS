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
            'is_cash_account' => 'sometimes|boolean',
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $isCash = filter_var($this->input('is_cash_account', false), FILTER_VALIDATE_BOOLEAN);
            if ($isCash && $this->input('type') !== 'Aset') {
                $validator->errors()->add(
                    'is_cash_account',
                    'Penanda akun kas/bank likuid (is_cash_account) hanya boleh diaktifkan untuk akun bertipe Aset.'
                );
            }
        });
    }
}
