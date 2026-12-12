<?php

namespace App\Http\Requests;

use App\Models\Account;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreExpenseRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = Auth::user();
        return $user !== null
            && $user->hasAnyRole(['Superadmin', 'Kasir'])
            && !empty($user->store_id);
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;

        return [
            'expense_category_id' => [
                'required',
                'integer',
                Rule::exists('expense_categories', 'id')->where(function ($q) use ($storeId) {
                    if (!empty($storeId)) {
                        $q->where('store_id', $storeId);
                    }
                }),
            ],
            'amount' => 'required|numeric|min:1|max:999999999999',
            'description' => 'required|string|max:255',
            'account_id'  => [
                'required',
                'integer',
                Rule::exists('accounts', 'id')->where(function ($q) use ($storeId) {
                    if (!empty($storeId)) {
                        $q->where('store_id', $storeId);
                    }
                    (new Account())->scopeLiquidCashOrBank($q);
                }),
            ],
        ];
    }
}
