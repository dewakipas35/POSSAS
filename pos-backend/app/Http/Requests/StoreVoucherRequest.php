<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreVoucherRequest extends FormRequest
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
        $merge = [];

        if ($this->has('valid_from') && is_string($this->input('valid_from'))) {
            $vf = trim($this->input('valid_from'));
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $vf)) {
                $merge['valid_from'] = $vf . ' 00:00:00';
            }
        }

        if ($this->has('valid_to') && is_string($this->input('valid_to'))) {
            $vt = trim($this->input('valid_to'));
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $vt)) {
                $merge['valid_to'] = $vt . ' 23:59:59';
            }
        }

        if (!empty($merge)) {
            $this->merge($merge);
        }
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;

        return [
            'code' => [
                'required',
                'string',
                'max:50',
                Rule::unique('vouchers', 'code')->where(fn ($q) => $q->where('store_id', $storeId)->whereNull('deleted_at')),
            ],
            'type' => 'required|string|in:fixed,percent',
            'value' => [
                'bail',
                'required',
                'numeric',
                'gt:0',
                'max:999999999999',
                function ($attribute, $value, $fail) {
                    if ($this->input('type') === 'percent' && (float) $value > 100) {
                        $fail('Diskon persentase tidak boleh lebih dari 100.');
                    }
                },
            ],
            'max_uses' => 'nullable|integer|min:1|max:2147483647',
            'valid_from' => 'nullable|date|after_or_equal:1970-01-02|before:2038-01-19',
            'valid_to' => array_values(array_filter([
                'nullable',
                'date',
                'after_or_equal:1970-01-02',
                'before:2038-01-19',
                $this->filled('valid_from') ? 'after_or_equal:valid_from' : null,
            ])),
            'is_active' => 'sometimes|boolean',
        ];
    }
}
