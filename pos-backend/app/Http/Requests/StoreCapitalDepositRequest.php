<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreCapitalDepositRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }

    public function rules(): array
    {
        $storeId = Auth::user()->store_id;

        return [
            'account_id' => [
                'required',
                'integer',
                Rule::exists('accounts', 'id')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'amount' => 'required|numeric|not_in:0|min:-99999999999|max:99999999999',
            'type' => 'nullable|string|in:capital,mutasi,suntik,tarik,transfer',
            'description' => 'nullable|string',
            'notes' => 'nullable|string',
        ];
    }
}
