<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

// Nama class diubah
class ProductPlanningDetailResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'product_id' => $this->product_id,
            'product_name' => $this->product->name, // Ambil nama produk dari relasi
            'quantity' => $this->quantity,
            'price_per_unit' => (float) $this->price_per_unit,
            'subtotal' => (float) $this->subtotal,
        ];
    }
}
