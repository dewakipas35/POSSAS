<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;

class UpdateSettingRequest extends FormRequest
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
        return [
            'settings' => 'required|array', // Pastikan data yang dikirim adalah sebuah object/array
            'settings.store_name' => 'nullable|string',
            'settings.store_logo' => 'nullable|string',
            'settings.store_address' => 'nullable|string',
            'settings.tax_rate_percent' => 'nullable|numeric|min:0|max:100',
            'settings.ppn_percentage' => 'nullable|numeric|min:0|max:100',
            'settings.receipt_footer' => 'nullable|string',
            'settings.midtrans_server_key' => 'nullable|string',
            'settings.midtrans_client_key' => 'nullable|string',
            'settings.midtrans_is_production' => 'nullable',
            'settings.midtrans_merchant_id' => 'nullable|string',
            'settings.payout_bank_name' => 'nullable|string|max:100',
            'settings.payout_account_number' => 'nullable|string|max:50',
            'settings.payout_account_holder' => 'nullable|string|max:150',
        ];
    }
}
