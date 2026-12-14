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
        return (Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false)
            && !empty(Auth::user()?->store_id);
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;

        return [
            'supplier_id' => [
                'required',
                'integer',
                Rule::exists('suppliers', 'id')->where(function ($q) use ($storeId) {
                    $q->whereNull('deleted_at');
                    if (!empty($storeId)) {
                        $q->where('store_id', $storeId);
                    } else {
                        $q->whereRaw('1 = 0');
                    }
                }),
            ],
            'notes' => 'nullable|string|max:1000',
            'details' => 'required|array|min:1',
            'details.*.quantity' => 'required|integer|min:1|max:1000000',
            'details.*.price_per_unit' => 'required|numeric|min:0|max:999999999999',
            'details.*.item_type' => ['required', Rule::in(['material', 'product'])],
            'details.*.item_id' => ['required', 'integer', function ($attribute, $value, $fail) use ($storeId) {
                if (empty($storeId)) {
                    $fail('Konteks toko tidak valid.');
                    return;
                }

                // Cek apakah item_id ada di tabel yang benar (materials atau products) milik toko aktif
                $index = explode('.', $attribute)[1];
                $type = $this->input("details.{$index}.item_type");

                if ($type === 'material') {
                    if (!Material::where('store_id', $storeId)->where('id', $value)->exists()) {
                        $fail('The selected material is invalid.');
                    }
                } elseif ($type === 'product') {
                    if (!Product::where('store_id', $storeId)->whereNull('deleted_at')->where('id', $value)->exists()) {
                        $fail('The selected product is invalid.');
                    }
                }
            }],
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $details = $this->input('details', []);
            if (!is_array($details)) {
                return;
            }

            $seen = [];
            $calculatedTotal = 0.0;
            foreach ($details as $index => $detail) {
                if (!is_array($detail)) {
                    continue;
                }

                $qty = is_numeric($detail['quantity'] ?? null) ? (float) $detail['quantity'] : 0.0;
                $price = is_numeric($detail['price_per_unit'] ?? null) ? (float) $detail['price_per_unit'] : 0.0;
                if ($qty > 0 && $price >= 0) {
                    $calculatedTotal = round($calculatedTotal + round($qty * $price, 2), 2);
                }

                $itemType = $detail['item_type'] ?? null;
                $itemId = $detail['item_id'] ?? null;

                if ($itemType === null || $itemType === '' || $itemId === null || $itemId === '') {
                    continue;
                }

                $key = strtolower((string) $itemType) . ':' . (string) $itemId;
                if (isset($seen[$key])) {
                    $firstIndex = $seen[$key];
                    if (!$validator->errors()->has("details.{$firstIndex}.item_id")) {
                        $validator->errors()->add(
                            "details.{$firstIndex}.item_id",
                            'Item yang sama tidak boleh ditambahkan lebih dari satu kali dalam satu PO.'
                        );
                    }
                    $validator->errors()->add(
                        "details.{$index}.item_id",
                        'Item yang sama tidak boleh ditambahkan lebih dari satu kali dalam satu PO.'
                    );
                } else {
                    $seen[$key] = $index;
                }
            }

            if ($calculatedTotal > 9999999999999.99) {
                $validator->errors()->add(
                    'details',
                    'Total nilai pembelian melebihi batas maksimum yang didukung sistem.'
                );
            }
        });
    }
}
