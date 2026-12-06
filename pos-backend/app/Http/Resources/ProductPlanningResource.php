<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use App\Http\Resources\SupplierResource;

// Nama class diubah
class ProductPlanningResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            // Anda bisa sesuaikan nama field ini jika mau
            'planning_number' => $this->planning_number,
            'total_amount' => (float) $this->total_amount,
            'status' => $this->status,
            'notes' => $this->notes,
            'created_at' => $this->created_at,
            'supplier' => new SupplierResource($this->whenLoaded('supplier')),
            'user' => $this->whenLoaded('user'),
            // Referensi ke resource detail juga harus diubah
            'details' => ProductPlanningDetailResource::collection($this->whenLoaded('details')),
        ];
    }
}
