<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SaleResource extends JsonResource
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
            'payment_status' => $this->payment_status,
            'total_amount' => (float) $this->total_amount,
            'tax_amount' => (float) ($this->tax_amount ?? 0),
            'voucher_code' => $this->voucher_code,          // <-- Tambah
            'discount_amount' => (float) $this->discount_amount, // <-- Tambah
            'final_amount' => (float) $this->final_amount,    // <-- Tambah
            'transaction_time' => $this->created_at->toDateTimeString(),
            'details' => SaleDetailResource::collection($this->whenLoaded('details')),
        ];
    }
}
