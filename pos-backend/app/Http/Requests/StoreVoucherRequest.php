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
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }
    public function rules(): array
    {
        $storeId = Auth::user()->store_id;

        return [
            'code' => [
                'required',
                'string',
                Rule::unique('vouchers', 'code')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'type' => 'required|string|in:fixed,percent',
            'value' => [
                'required',
                'numeric',
                'min:0',
                'max:999999999999',
                function ($attribute, $value, $fail) {
                    if ($this->input('type') === 'percent' && (float) $value > 100) {
                        $fail('Diskon persentase tidak boleh lebih dari 100.');
                    }
                },
            ],
            'max_uses' => 'nullable|integer|min:1',
            'valid_from' => 'nullable|date',
            'valid_to' => array_values(array_filter([
                'nullable',
                'date',
                $this->filled('valid_from') ? 'after_or_equal:valid_from' : null,
            ])),
            'is_active' => 'sometimes|boolean',
        ];
    }
}
