<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SaleDetailResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        // Gunakan hasil pre-agregasi dari controller bila tersedia (menghindari N+1 query per item)
        $returnedQuantity = array_key_exists('returned_quantity', $this->resource->getAttributes())
            ? (int) $this->resource->getAttribute('returned_quantity')
            : (int) \App\Models\SaleReturnDetail::whereHas('saleReturn', function ($q) {
                $q->where('sale_id', $this->sale_id);
            })->where('product_id', $this->product_id)->sum('quantity');

        return [
            'id' => $this->id,
            'product_id' => $this->product_id,
            'product_name' => $this->product?->name ?? 'Produk Dihapus',
            'quantity' => $this->quantity,
            'returned_quantity' => $returnedQuantity,
            'price_per_unit' => (float) $this->price_per_unit,
            'subtotal' => (float) $this->subtotal,
        ];
    }
}
