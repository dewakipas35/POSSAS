<?php

namespace App\Http\Requests;

use App\Models\Material;
use App\Models\Product;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreProductPlanningRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }

    public function rules(): array
    {
        $storeId = Auth::user()->store_id;

        return [
            'supplier_id' => [
                'required',
                'integer',
                Rule::exists('suppliers', 'id')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'notes' => 'nullable|string',
            'details' => 'required|array|min:1',
            'details.*.quantity' => 'required|integer|min:1',
            'details.*.price_per_unit' => 'required|numeric|min:0',
            'details.*.item_type' => ['required', Rule::in(['material', 'product'])],
            'details.*.item_id' => ['required', 'integer', function ($attribute, $value, $fail) {
                // Cek apakah item_id ada di tabel yang benar (materials atau products)
                $index = explode('.', $attribute)[1];
                $type = $this->input("details.{$index}.item_type");

                if ($type === 'material') {
                    if (!Material::find($value)) {
                        $fail('The selected material is invalid.');
                    }
                } elseif ($type === 'product') {
                    if (!Product::find($value)) {
                        $fail('The selected product is invalid.');
                    }
                }
            }],
        ];
    }
}
