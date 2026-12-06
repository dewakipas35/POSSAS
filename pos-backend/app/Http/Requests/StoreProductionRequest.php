<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreProductionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }

    public function rules(): array
    {
        $storeId = Auth::user()->store_id;

        return [
            'product_id' => [
                'required',
                'integer',
                Rule::exists('products', 'id')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'quantity_target' => 'required|integer|min:1',
            'materials' => 'required|array|min:1',
            'materials.*.material_id' => [
                'required',
                'integer',
                'distinct',
                Rule::exists('materials', 'id')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'materials.*.quantity_used' => 'required|numeric|min:0.0001',
        ];
    }
}
