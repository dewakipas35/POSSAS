<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreSaleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Kasir', 'Superadmin', 'Developer']);
    }

    public function rules(): array
    {
        $storeId = Auth::user()->store_id;

        return [
            'payment_method_id' => [
                'required',
                'integer',
                Rule::exists('payment_methods', 'id')->where(fn($q) => $q->where('store_id', $storeId)->where('is_active', true)),
            ],
            'details' => 'required|array|min:1',
            'details.*.product_id' => [
                'required',
                'integer',
                'distinct',
                Rule::exists('products', 'id')->where(fn($q) => $q->where('store_id', $storeId)->whereNull('deleted_at')),
            ],
            'details.*.quantity' => 'required|integer|min:1|max:9999',
            'voucher_code' => [
                'nullable',
                'string',
                Rule::exists('vouchers', 'code')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
        ];
    }
}
