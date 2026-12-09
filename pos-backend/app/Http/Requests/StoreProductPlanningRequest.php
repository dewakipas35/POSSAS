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
        return Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false;
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;

        return [
            'supplier_id' => [
                'required',
                'integer',
                Rule::exists('suppliers', 'id')->where(fn($q) => !empty($storeId) ? $q->where('store_id', $storeId) : $q),
            ],
            'notes' => 'nullable|string',
            'details' => 'required|array|min:1',
            'details.*.quantity' => 'required|integer|min:1',
            'details.*.price_per_unit' => 'required|numeric|min:0|max:999999999999',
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

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $details = $this->input('details', []);
            if (!is_array($details)) {
                return;
            }

            $seen = [];
            foreach ($details as $index => $detail) {
                if (!is_array($detail)) {
                    continue;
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
        });
    }
}
