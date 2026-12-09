<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;

class CloseCashierSessionRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Kasir', 'Superadmin', 'Developer']);
    }
    public function rules(): array
    {
        return [
            'closing_balance' => 'required|numeric|min:0|max:999999999999',
        ];
    }
}
