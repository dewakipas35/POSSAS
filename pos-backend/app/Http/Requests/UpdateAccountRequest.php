<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Support\Facades\Auth;

class UpdateAccountRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false;
    }

    public function rules(): array
    {
        $routeAccount = $this->route('account');
        $accountId = is_object($routeAccount) ? $routeAccount->id : $routeAccount;
        $storeId = is_object($routeAccount)
            ? ($routeAccount->store_id ?? Auth::user()?->store_id)
            : Auth::user()?->store_id;

        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'code' => [
                'sometimes',
                'required',
                'string',
                'max:50',
                Rule::unique('accounts', 'code')
                    ->ignore($accountId)
                    ->where(fn ($q) => !empty($storeId) ? $q->where('store_id', $storeId) : $q->whereNull('store_id')),
            ],
            'type' => ['sometimes', 'required', Rule::in(['Aset', 'Liabilitas', 'Ekuitas', 'Pendapatan', 'Biaya'])],
            'account_number' => 'sometimes|nullable|string|max:50',
            'is_cash_account' => 'sometimes|boolean',
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $routeAccount = $this->route('account');
            if (!$routeAccount instanceof \App\Models\Account && $routeAccount !== null) {
                $routeAccount = \App\Models\Account::find($routeAccount);
            }

            if (
                !$validator->errors()->has('type')
                && $routeAccount instanceof \App\Models\Account
                && $this->filled('type')
                && $this->input('type') !== $routeAccount->type
                && $routeAccount->journalEntries()->exists()
            ) {
                $validator->errors()->add(
                    'type',
                    'Tipe akun tidak dapat diubah karena akun ini sudah memiliki riwayat jurnal transaksi.'
                );
            }

            if ($this->has('is_cash_account')) {
                $wantsCash = filter_var($this->input('is_cash_account'), FILTER_VALIDATE_BOOLEAN);
                $effectiveType = $this->filled('type')
                    ? (string) $this->input('type')
                    : (string) ($routeAccount?->type ?? '');
                $effectiveCode = $this->filled('code')
                    ? trim((string) $this->input('code'))
                    : trim((string) ($routeAccount?->code ?? ''));

                if ($wantsCash && $effectiveType !== 'Aset') {
                    $validator->errors()->add(
                        'is_cash_account',
                        'Penanda akun kas/bank likuid hanya boleh diaktifkan untuk akun bertipe Aset.'
                    );
                }
                if ($wantsCash && $effectiveCode === '1103') {
                    $validator->errors()->add(
                        'is_cash_account',
                        'Akun Persediaan (1103) tidak boleh ditandai sebagai akun kas/bank likuid.'
                    );
                }
            }
        });
    }
}
