<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class AllocateProfitRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }

    public function rules(): array
    {
        $storeId = Auth::user()->store_id;

        return [
            'description' => 'nullable|string|max:255',
            'action_type' => 'nullable|string|in:tarik_tunai,tarik_bank,tabung_bank,reinvestasi',
            'account_id' => [
                'required_if:action_type,tarik_bank,tabung_bank',
                'nullable',
                'integer',
                Rule::exists('accounts', 'id')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'amount' => 'nullable|numeric|min:1',
            'allocations' => 'nullable|array',
            'allocations.*.account_id' => [
                'required_with:allocations',
                'integer',
                Rule::exists('accounts', 'id')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'allocations.*.amount' => 'required_with:allocations|numeric|min:1',
        ];
    }
}
