<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SaleReturnDetailResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'product_name' => $this->product?->name ?? 'Produk Dihapus',
            'quantity' => $this->quantity,
            'price_per_unit' => (float) $this->price_per_unit,
            'subtotal' => (float) $this->subtotal,
        ];
    }
}
