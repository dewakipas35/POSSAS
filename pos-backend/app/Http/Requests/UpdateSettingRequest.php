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

    protected function prepareForValidation(): void
    {
        $settings = $this->input('settings');
        if (!is_array($settings)) {
            return;
        }

        $normalized = [];
        foreach ($settings as $key => $value) {
            if (is_array($value) && isset($value['key'])) {
                $normalized[$value['key']] = $value['value'] ?? null;
            } else {
                $normalized[$key] = $value;
            }
        }

        $nullableTrimKeys = [
            'tax_rate_percent',
            'ppn_percentage',
            'payout_bank_name',
            'payout_account_number',
            'payout_account_holder',
            'payout_account_name',
        ];

        foreach ($nullableTrimKeys as $field) {
            if (!array_key_exists($field, $normalized)) {
                continue;
            }

            $val = $normalized[$field];
            if ($field === 'payout_account_number' && (is_int($val) || is_float($val))) {
                $val = (string) $val;
            }

            if (is_string($val)) {
                $trimmed = trim($val);
                $normalized[$field] = $trimmed === '' ? null : $trimmed;
            }
        }

        $this->merge(['settings' => $normalized]);
    }

    public function rules(): array
    {
        return [
            'settings' => 'required|array', // Pastikan data yang dikirim adalah sebuah object/array
            'settings.store_name' => 'nullable|string|max:150',
            'settings.store_logo' => 'nullable|string',
            'settings.store_address' => 'nullable|string|max:500',
            'settings.tax_rate_percent' => 'nullable|numeric|min:0|max:100',
            'settings.ppn_percentage' => 'nullable|numeric|min:0|max:100',
            'settings.receipt_footer' => 'nullable|string|max:500',
            'settings.midtrans_server_key' => 'nullable|string|max:255',
            'settings.midtrans_client_key' => 'nullable|string|max:255',
            'settings.midtrans_is_production' => 'nullable',
            'settings.midtrans_merchant_id' => 'nullable|string|max:100',
            'settings.payout_bank_name' => 'nullable|string|max:100',
            'settings.payout_account_number' => ['nullable', 'string', 'min:5', 'max:30', 'regex:/^[0-9]+$/'],
            'settings.payout_account_holder' => 'nullable|string|max:150',
            'settings.payout_account_name' => 'nullable|string|max:150',
        ];
    }

    public function messages(): array
    {
        return [
            'settings.tax_rate_percent.numeric' => 'Tarif pajak (PPN) harus berupa angka.',
            'settings.tax_rate_percent.min' => 'Tarif pajak (PPN) minimal 0%.',
            'settings.tax_rate_percent.max' => 'Tarif pajak (PPN) maksimal 100%.',
            'settings.ppn_percentage.numeric' => 'Persentase PPN harus berupa angka.',
            'settings.ppn_percentage.min' => 'Persentase PPN minimal 0%.',
            'settings.ppn_percentage.max' => 'Persentase PPN maksimal 100%.',
            'settings.payout_account_number.regex' => 'Nomor rekening hanya boleh berisi angka (0-9).',
            'settings.payout_account_number.min' => 'Nomor rekening minimal 5 digit.',
            'settings.payout_account_number.max' => 'Nomor rekening maksimal 30 digit.',
        ];
    }
}
