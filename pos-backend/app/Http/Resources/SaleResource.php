<?php

namespace App\Http\Resources;

use App\Models\Sale;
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
        if (
            $this->resource instanceof Sale
            && $this->resource->payment_status === 'needs_reconciliation'
            && $this->resource->reconciliationMeta === null
        ) {
            Sale::attachReconciliationMetadata([$this->resource]);
        }

        return [
            'id' => $this->id,
            'payment_status' => $this->payment_status,
            'total_amount' => (float) $this->total_amount,
            'tax_amount' => (float) ($this->tax_amount ?? 0),
            'voucher_code' => $this->voucher_code,          // <-- Tambah
            'discount_amount' => (float) $this->discount_amount, // <-- Tambah
            'final_amount' => (float) $this->final_amount,    // <-- Tambah
            'gateway_refunded_amount' => (float) ($this->gateway_refunded_amount ?? 0),
            'gateway_refund_journaled_amount' => (float) ($this->gateway_refund_journaled_amount ?? 0),
            'origin' => $this->origin,
            'unbooked_gateway_refund' => $this->unbooked_gateway_refund,
            'remaining_reversible' => $this->remaining_reversible,
            'transaction_time' => $this->created_at->toDateTimeString(),
            'details' => SaleDetailResource::collection($this->whenLoaded('details')),
        ];
    }
}
