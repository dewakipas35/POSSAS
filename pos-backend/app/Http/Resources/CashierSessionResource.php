<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CashierSessionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'cashier_name' => $this->user->name,
            'opening_balance' => (float) $this->opening_balance,
            'closing_balance' => (float) $this->closing_balance,
            'status' => $this->status,
            'opened_at' => $this->opened_at->toDateTimeString(),
            'closed_at' => $this->closed_at?->toDateTimeString(),
        ];
    }
}
