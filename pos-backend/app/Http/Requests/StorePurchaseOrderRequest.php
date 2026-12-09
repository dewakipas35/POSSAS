<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StorePurchaseOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false;
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;

        $supplierExists = Rule::exists('suppliers', 'id');
        $productExists = Rule::exists('products', 'id');
        if (!empty($storeId)) {
            $supplierExists->where(fn ($q) => $q->where('store_id', $storeId));
            $productExists->where(fn ($q) => $q->where('store_id', $storeId));
        }

        return [
            'supplier_id' => ['required', 'integer', $supplierExists],
            'notes' => 'nullable|string',
            'details' => 'required|array|min:1', // Pastikan 'details' adalah array dan tidak kosong
            'details.*.product_id' => ['required', 'integer', 'distinct', $productExists], // Validasi setiap item di dalam array
            'details.*.quantity' => 'required|integer|min:1',
            'details.*.price_per_unit' => 'required|numeric|min:0|max:999999999999',
        ];
    }
}
