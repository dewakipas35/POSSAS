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
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            if ($validator->errors()->has('type')) {
                return;
            }

            $routeAccount = $this->route('account');
            if (!$routeAccount instanceof \App\Models\Account && $routeAccount !== null) {
                $routeAccount = \App\Models\Account::find($routeAccount);
            }

            if (
                $routeAccount instanceof \App\Models\Account
                && $this->filled('type')
                && $this->input('type') !== $routeAccount->type
                && $routeAccount->journalEntries()->exists()
            ) {
                $validator->errors()->add(
                    'type',
                    'Tipe akun tidak dapat diubah karena akun ini sudah memiliki riwayat jurnal transaksi.'
                );
            }
        });
    }
}
