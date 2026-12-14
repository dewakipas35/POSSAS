<?php

namespace App\Http\Requests;

use App\Models\Account;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreCapitalDepositRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false)
            && !empty(Auth::user()?->store_id);
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;
        $type = $this->input('type');
        $isTransfer = in_array($type, ['mutasi', 'transfer'], true);

        $accountExists = Rule::exists('accounts', 'id')->where(function ($q) use ($storeId, $isTransfer) {
            if (!empty($storeId)) {
                $q->where('store_id', $storeId);
            } else {
                $q->whereRaw('1 = 0');
            }
            (new Account())->scopeLiquidCashOrBank($q);
            if ($isTransfer) {
                $q->where('code', '!=', '1101');
            }
        });

        return [
            'account_id' => [
                'required',
                'integer',
                $accountExists,
            ],
            'amount' => 'required|numeric|not_in:0|min:-999999999999|max:999999999999',
            'type' => 'nullable|string|in:capital,mutasi,suntik,tarik,transfer',
            'description' => 'nullable|string|max:180',
            'notes' => 'nullable|string|max:180',
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            if (!$this->filled('amount') || !is_numeric($this->input('amount'))) {
                return;
            }

            $rawAmount = (float) $this->input('amount');
            if (abs($rawAmount) < 1) {
                $validator->errors()->add('amount', 'Nominal transaksi minimal Rp 1.');
                return;
            }

            $type = $this->input('type');
            if ($type === 'suntik' && $rawAmount < 0) {
                $validator->errors()->add('amount', 'Nominal suntik modal harus bernilai positif.');
            }
        });
    }
}
