<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreSaleReturnRequest extends FormRequest
{
    public function authorize(): bool
    {
        // Direvisi agar lebih aman
        return Auth::user()->hasAnyRole(['Superadmin', 'Kasir', 'Developer']);
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;
        $productExistsRule = Rule::exists('products', 'id');
        if (!empty($storeId)) {
            $productExistsRule = $productExistsRule->where(fn ($q) => $q->where('store_id', $storeId));
        }

        return [
            'notes' => 'nullable|string|max:500',
            // Diubah menjadi 'details' agar konsisten
            'details' => 'required|array|min:1',
            'details.*.product_id' => ['required', 'integer', $productExistsRule, 'distinct'],
            'details.*.quantity' => 'required|integer|min:1',
        ];
    }

    public function withValidator($validator)
    {
        $validator->after(function ($validator) {
            if ($validator->errors()->isNotEmpty() || !is_array($this->input('details'))) {
                return;
            }

            $saleDetails = $this->sale->details()->pluck('quantity', 'product_id');

            // Diubah menjadi 'details' agar konsisten
            foreach ($this->input('details') as $index => $itemToReturn) {
                $productId = $itemToReturn['product_id'];
                $quantityToReturn = $itemToReturn['quantity'];

                if (!isset($saleDetails[$productId])) {
                    $validator->errors()->add("details.{$index}.product_id", "Produk ini tidak ada di transaksi penjualan asli.");
                    continue;
                }

                $originalQuantity = $saleDetails[$productId];

                $previouslyReturned = \App\Models\SaleReturnDetail::whereHas('saleReturn', function ($q) {
                    $q->where('sale_id', $this->sale->id);
                })->where('product_id', $productId)->sum('quantity');

                $availableQuantity = $originalQuantity - $previouslyReturned;

                if ($quantityToReturn > $availableQuantity) {
                    $validator->errors()->add("details.{$index}.quantity", "Sisa yang bisa diretur untuk produk ini hanya {$availableQuantity}.");
                }
            }
        });
    }
}
