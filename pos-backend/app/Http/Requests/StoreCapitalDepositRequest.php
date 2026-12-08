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
        $storeId = Auth::user()?->store_id;

        $accountExists = Rule::exists('accounts', 'id')->where(function ($q) use ($storeId) {
            if (!empty($storeId)) {
                $q->where('store_id', $storeId);
            }
            $q->where('type', 'Aset');
        });

        return [
            'account_id' => [
                'required',
                'integer',
                $accountExists,
            ],
            'amount' => 'required|numeric|not_in:0|min:-99999999999|max:99999999999',
            'type' => 'nullable|string|in:capital,mutasi,suntik,tarik,transfer',
            'description' => 'nullable|string',
            'notes' => 'nullable|string',
        ];
    }
}
