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
                function ($attribute, $value, $fail) {
                    if (request('type') === 'percent' && $value > 100) {
                        $fail('Diskon persentase tidak boleh lebih dari 100.');
                    }
                },
            ],
            'max_uses' => 'nullable|integer|min:1',
            'valid_from' => 'nullable|date',
            'valid_to' => 'nullable|date|after_or_equal:valid_from',
            'is_active' => 'sometimes|boolean',
        ];
    }
}
