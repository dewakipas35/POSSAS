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
            if (is_array($value) && isset($value['key']) && is_string($value['key'])) {
                $normalized[$value['key']] = $value['value'] ?? null;
            } else {
                $normalized[$key] = $value;
            }
        }

        if (array_key_exists('midtrans_is_production', $normalized) && is_string($normalized['midtrans_is_production'])) {
            $lowerProd = strtolower(trim($normalized['midtrans_is_production']));
            if ($lowerProd === 'true') {
                $normalized['midtrans_is_production'] = true;
            } elseif ($lowerProd === 'false') {
                $normalized['midtrans_is_production'] = false;
            } elseif ($lowerProd === '') {
                $normalized['midtrans_is_production'] = null;
            }
        }

        $nullableTrimKeys = [
            'store_logo',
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
            'settings.*' => [
                function ($attribute, $value, $fail) {
                    if ($value !== null && !is_scalar($value)) {
                        $fail('Nilai pengaturan harus berupa teks, angka, atau boolean.');
                    }
                },
            ],
            'settings.store_name' => 'nullable|string|max:150',
            'settings.store_logo' => [
                'bail',
                'nullable',
                'string',
                'max:524288',
                function ($attribute, $value, $fail) {
                    if (!is_string($value) || $value === '') {
                        return;
                    }

                    $trimmed = trim($value);
                    $isHttpUrl = (bool) preg_match('/^https?:\/\//i', $trimmed)
                        && filter_var($trimmed, FILTER_VALIDATE_URL) !== false;
                    $isStoragePath = (bool) preg_match('/^\/storage\/[A-Za-z0-9._\/-]+$/', $trimmed)
                        && !str_contains($trimmed, '..');
                    $isSafeRasterDataUri = (bool) preg_match(
                        '/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+\/=]+$/i',
                        $trimmed
                    );

                    if (!$isHttpUrl && !$isStoragePath && !$isSafeRasterDataUri) {
                        $fail('Format logo toko tidak valid. Gunakan URL http(s), path /storage/..., atau gambar base64 (PNG, JPG, GIF, WEBP).');
                    }
                },
            ],
            'settings.store_address' => 'nullable|string|max:500',
            'settings.tax_rate_percent' => 'nullable|numeric|min:0|max:100',
            'settings.ppn_percentage' => 'nullable|numeric|min:0|max:100',
            'settings.receipt_footer' => 'nullable|string|max:500',
            'settings.midtrans_server_key' => 'nullable|string|max:255',
            'settings.midtrans_client_key' => 'nullable|string|max:255',
            'settings.midtrans_is_production' => 'nullable|boolean',
            'settings.midtrans_merchant_id' => 'nullable|string|max:100',
            'settings.clear_custom_midtrans_keys' => 'nullable|boolean',
            'settings.payout_bank_name' => [
                'bail',
                'nullable',
                'string',
                'max:50',
                function ($attribute, $value, $fail) {
                    if (!is_string($value) || trim($value) === '') {
                        return;
                    }
                    if (\App\Services\MidtransIrisService::resolveBankCode($value) === null) {
                        $fail('Nama bank pencairan tidak dikenal atau belum didukung oleh Midtrans IRIS (contoh: BCA, Mandiri, BNI, BRI, BSI, CIMB, Permata, Danamon, Jago, SeaBank).');
                    }
                },
            ],
            'settings.payout_account_number' => ['nullable', 'string', 'min:5', 'max:30', 'regex:/^[0-9]+$/'],
            'settings.payout_account_holder' => 'nullable|string|max:100',
            'settings.payout_account_name' => 'nullable|string|max:100',
        ];
    }

    public function messages(): array
    {
        return [
            'settings.store_logo.max' => 'Ukuran logo toko terlalu besar (maksimal 512 KB).',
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
