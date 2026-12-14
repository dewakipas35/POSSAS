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
                'regex:/^[1-5]\d{3,5}$/',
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

            $effectiveType = $this->filled('type')
                ? (string) $this->input('type')
                : (string) ($routeAccount?->type ?? '');
            $effectiveCode = $this->filled('code')
                ? trim((string) $this->input('code'))
                : trim((string) ($routeAccount?->code ?? ''));

            if ($this->filled('code') && !$validator->errors()->has('code')) {
                $typePrefixMap = [
                    'Aset' => '1',
                    'Liabilitas' => '2',
                    'Ekuitas' => '3',
                    'Pendapatan' => '4',
                    'Biaya' => '5',
                ];

                if (
                    !$validator->errors()->has('type')
                    && isset($typePrefixMap[$effectiveType])
                    && !str_starts_with($effectiveCode, $typePrefixMap[$effectiveType])
                ) {
                    $validator->errors()->add(
                        'code',
                        "Kode akun untuk tipe {$effectiveType} harus diawali angka {$typePrefixMap[$effectiveType]}."
                    );
                }

                $reservedSystemCodes = [
                    '1101', '1102', '1103',
                    '2101', '2102',
                    '3101', '3102',
                    '4101', '4102',
                    '5101', '5102', '5103',
                ];
                $currentCode = trim((string) ($routeAccount?->code ?? ''));
                if ($effectiveCode !== $currentCode && in_array($effectiveCode, $reservedSystemCodes, true)) {
                    $targetStoreId = $routeAccount?->store_id ?? Auth::user()?->store_id;
                    $hasSystemAccounts = !empty($targetStoreId)
                        && \App\Models\Account::withoutGlobalScopes()
                            ->where('store_id', $targetStoreId)
                            ->where('is_system', true)
                            ->exists();

                    // Tolak seluruh kode sistem pada toko terinisialisasi (serta kode sistem selain 1101 pada fixture minimal tanpa akun sistem)
                    if ($hasSystemAccounts || $effectiveCode !== '1101') {
                        $validator->errors()->add(
                            'code',
                            "Kode akun '{$effectiveCode}' dicadangkan untuk akun sistem."
                        );
                    }
                }
            }

            if ($this->has('is_cash_account')) {
                $wantsCash = filter_var($this->input('is_cash_account'), FILTER_VALIDATE_BOOLEAN);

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
