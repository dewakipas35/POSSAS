<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreProductionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false)
            && !empty(Auth::user()?->store_id);
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;

        return [
            'product_id' => [
                'required',
                'integer',
                Rule::exists('products', 'id')->where(function ($q) use ($storeId) {
                    $q->whereNull('deleted_at');
                    if (!empty($storeId)) {
                        $q->where('store_id', $storeId);
                    } else {
                        $q->whereRaw('1 = 0');
                    }
                }),
            ],
            'quantity_target' => 'required|integer|min:1|max:1000000',
            'notes' => 'nullable|string|max:1000',
            'materials' => 'required|array|min:1',
            'materials.*.material_id' => [
                'required',
                'integer',
                'distinct',
                Rule::exists('materials', 'id')->where(function ($q) use ($storeId) {
                    if (!empty($storeId)) {
                        $q->where('store_id', $storeId);
                    } else {
                        $q->whereRaw('1 = 0');
                    }
                }),
            ],
            'materials.*.quantity_used' => 'required|numeric|min:0.0001|max:1000000',
        ];
    }
}
