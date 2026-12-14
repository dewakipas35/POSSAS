<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class AccountResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'code' => $this->code,
            'type' => $this->type,
            'account_number' => $this->account_number,
            'balance' => $this->when(
                $request->user()?->hasAnyRole(['Superadmin', 'Developer']),
                $this->calculated_balance ?? $this->balance
            ),
            'is_cash_account' => (bool) $this->is_cash_account,
            'is_system' => (bool) $this->is_system,
        ];
    }
}
