<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CapitalDepositResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type ?? 'capital',
            'amount' => (float) $this->amount,
            'description' => $this->description,
            'notes' => $this->description,
            'created_at' => $this->created_at,
            'user' => new UserResource($this->whenLoaded('user')),
            'account' => new AccountResource($this->whenLoaded('account')),
        ];
    }
}
