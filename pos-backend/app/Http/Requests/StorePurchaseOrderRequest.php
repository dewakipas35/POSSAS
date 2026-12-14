<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StorePurchaseOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false)
            && !empty(Auth::user()?->store_id);
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;

        $supplierExists = Rule::exists('suppliers', 'id')->where(function ($q) use ($storeId) {
            $q->whereNull('deleted_at');
            if (!empty($storeId)) {
                $q->where('store_id', $storeId);
            } else {
                $q->whereRaw('1 = 0');
            }
        });

        $productExists = Rule::exists('products', 'id')->where(function ($q) use ($storeId) {
            $q->whereNull('deleted_at');
            if (!empty($storeId)) {
                $q->where('store_id', $storeId);
            } else {
                $q->whereRaw('1 = 0');
            }
        });

        return [
            'supplier_id' => ['required', 'integer', $supplierExists],
            'notes' => 'nullable|string|max:1000',
            'details' => 'required|array|min:1', // Pastikan 'details' adalah array dan tidak kosong
            'details.*.product_id' => ['required', 'integer', 'distinct', $productExists], // Validasi setiap item di dalam array
            'details.*.quantity' => 'required|integer|min:1|max:1000000',
            'details.*.price_per_unit' => 'required|numeric|min:0|max:999999999999',
        ];
    }
}
