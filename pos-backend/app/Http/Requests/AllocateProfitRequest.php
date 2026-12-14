<?php

namespace App\Http\Requests;

use App\Models\Account;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class AllocateProfitRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false)
            && !empty(Auth::user()?->store_id);
    }

    public function rules(): array
    {
        $storeId = Auth::user()?->store_id;
        $actionType = $this->input('action_type');

        $bankAccountExists = Rule::exists('accounts', 'id')->where(function ($q) use ($storeId, $actionType) {
            if (!empty($storeId)) {
                $q->where('store_id', $storeId);
            } else {
                $q->whereRaw('1 = 0');
            }
            (new Account())->scopeLiquidCashOrBank($q);
            if (in_array($actionType, ['tabung_bank', 'tarik_bank'], true)) {
                $q->where('code', '!=', '1101');
            }
        });

        $allocationAccountExists = Rule::exists('accounts', 'id')->where(function ($q) use ($storeId) {
            if (!empty($storeId)) {
                $q->where('store_id', $storeId);
            } else {
                $q->whereRaw('1 = 0');
            }
            $q->where(function ($sub) {
                $sub->where('code', '3101')
                    ->orWhere(function ($asset) {
                        (new Account())->scopeLiquidCashOrBank($asset);
                    });
            });
        });

        return [
            'description' => 'nullable|string|max:255',
            'action_type' => 'nullable|string|in:tarik_tunai,tarik_bank,tabung_bank,reinvestasi',
            'account_id' => [
                'required_if:action_type,tarik_bank,tabung_bank',
                'nullable',
                'integer',
                $bankAccountExists,
            ],
            'amount' => 'required_with:action_type|nullable|numeric|min:1|max:999999999999',
            'allocations' => 'nullable|array|min:1',
            'allocations.*.account_id' => [
                'required_with:allocations',
                'integer',
                $allocationAccountExists,
            ],
            'allocations.*.amount' => 'required_with:allocations|numeric|min:1|max:999999999999',
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $hasActionType = $this->filled('action_type');
            $hasAmount = $this->filled('amount');
            $allocations = $this->input('allocations');
            $hasAllocations = is_array($allocations) && count($allocations) > 0;

            if (!$hasAmount && !$hasAllocations) {
                $validator->errors()->add('amount', 'Nominal alokasi (amount) atau daftar alokasi (allocations) wajib diisi.');
                $validator->errors()->add('allocations', 'Daftar alokasi (allocations) atau nominal alokasi (amount) wajib diisi.');
                return;
            }

            if (!$hasActionType && !$hasAllocations) {
                $validator->errors()->add('allocations', 'Pilih jenis aksi (action_type) atau isi daftar alokasi (allocations).');
            }
        });
    }
}
