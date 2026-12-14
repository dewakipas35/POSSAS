<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SaleReturnResource extends JsonResource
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
            'original_sale_id' => $this->sale_id,
            'total_refund_amount' => (float) $this->total_refund_amount,
            'processed_by' => $this->user?->name ?? 'User Dihapus',
            'return_time' => $this->created_at->toDateTimeString(),
            'details' => SaleReturnDetailResource::collection($this->whenLoaded('details')),
        ];
    }
}
