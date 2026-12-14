<?php

namespace App\Http\Requests;

use Carbon\Carbon;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class UpdateVoucherRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return Auth::user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false;
    }

    protected ?\App\Models\Voucher $resolvedVoucher = null;

    protected function prepareForValidation(): void
    {
        $merge = [];

        if ($this->has('valid_from') && is_string($this->input('valid_from'))) {
            $vf = trim($this->input('valid_from'));
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $vf)) {
                $merge['valid_from'] = $vf . ' 00:00:00';
            }
        }

        if ($this->has('valid_to') && is_string($this->input('valid_to'))) {
            $vt = trim($this->input('valid_to'));
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $vt)) {
                $merge['valid_to'] = $vt . ' 23:59:59';
            }
        }

        if (!empty($merge)) {
            $this->merge($merge);
        }
    }

    protected function resolveVoucherModel(): ?\App\Models\Voucher
    {
        if ($this->resolvedVoucher !== null) {
            return $this->resolvedVoucher;
        }

        $routeVoucher = $this->route('voucher');
        if ($routeVoucher instanceof \App\Models\Voucher) {
            return $this->resolvedVoucher = $routeVoucher;
        }

        if ($routeVoucher !== null && is_scalar($routeVoucher)) {
            return $this->resolvedVoucher = \App\Models\Voucher::find($routeVoucher);
        }

        return null;
    }

    public function rules(): array
    {
        $voucherModel = $this->resolveVoucherModel();
        $routeVoucher = $this->route('voucher');
        $voucherId = $voucherModel?->id ?? (is_scalar($routeVoucher) ? $routeVoucher : null);
        $storeId = $voucherModel?->store_id ?? Auth::user()?->store_id;

        return [
            'code' => [
                'sometimes',
                'required',
                'string',
                'max:50',
                Rule::unique('vouchers', 'code')
                    ->ignore($voucherId)
                    ->where(fn ($q) => (!empty($storeId) ? $q->where('store_id', $storeId) : $q->whereNull('store_id'))->whereNull('deleted_at')),
            ],
            'type' => 'sometimes|required|string|in:fixed,percent',
            'value' => [
                'bail',
                'sometimes',
                'required',
                'numeric',
                'gt:0',
                'max:999999999999',
                function ($attribute, $value, $fail) use ($voucherModel) {
                    $type = $this->input('type', $voucherModel?->type ?? 'fixed');
                    if ($type === 'percent' && (float) $value > 100) {
                        $fail('Diskon persentase tidak boleh lebih dari 100.');
                    }
                },
            ],
            'max_uses' => 'sometimes|nullable|integer|min:1|max:2147483647',
            'valid_from' => 'sometimes|nullable|date|after_or_equal:1970-01-02|before:2038-01-19',
            'valid_to' => array_values(array_filter([
                'sometimes',
                'nullable',
                'date',
                'after_or_equal:1970-01-02',
                'before:2038-01-19',
                $this->filled('valid_from') ? 'after_or_equal:valid_from' : null,
            ])),
            'is_active' => 'sometimes|boolean',
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $voucherModel = $this->resolveVoucherModel();

            if ($voucherModel && $this->filled('code') && !$validator->errors()->has('code')) {
                $incomingCode = is_string($this->input('code')) ? trim($this->input('code')) : '';
                if ($incomingCode !== '' && strcasecmp($incomingCode, (string) $voucherModel->code) !== 0) {
                    $hasBeenUsed = \App\Models\Sale::withoutGlobalScopes()
                        ->where('store_id', $voucherModel->store_id)
                        ->where('voucher_code', $voucherModel->code)
                        ->exists();

                    if ($hasBeenUsed) {
                        $validator->errors()->add(
                            'code',
                            'Kode voucher tidak dapat diubah karena sudah pernah digunakan dalam transaksi.'
                        );
                    }
                }
            }

            if (!$validator->errors()->has('value') && !$validator->errors()->has('type')) {
                $rawType = $this->input('type', $voucherModel?->type ?? 'fixed');
                $rawValue = $this->input('value', $voucherModel?->value ?? 0);
                $effectiveType = is_string($rawType) ? $rawType : 'fixed';
                $effectiveValue = is_numeric($rawValue) ? (float) $rawValue : 0.0;

                if ($effectiveType === 'percent' && $effectiveValue > 100) {
                    $validator->errors()->add('value', 'Diskon persentase tidak boleh lebih dari 100.');
                }
            }

            if (!$validator->errors()->has('valid_from') && !$validator->errors()->has('valid_to')) {
                $effectiveValidFrom = $this->exists('valid_from')
                    ? $this->input('valid_from')
                    : $voucherModel?->valid_from;
                $effectiveValidTo = $this->exists('valid_to')
                    ? $this->input('valid_to')
                    : $voucherModel?->valid_to;

                if (
                    !empty($effectiveValidFrom)
                    && !empty($effectiveValidTo)
                    && (is_string($effectiveValidFrom) || $effectiveValidFrom instanceof \DateTimeInterface)
                    && (is_string($effectiveValidTo) || $effectiveValidTo instanceof \DateTimeInterface)
                ) {
                    try {
                        $fromDate = Carbon::parse($effectiveValidFrom);
                        $toDate = Carbon::parse($effectiveValidTo);

                        if ($toDate->lt($fromDate)) {
                            $validator->errors()->add(
                                'valid_to',
                                'Tanggal berakhir (valid_to) harus sama dengan atau setelah tanggal mulai (valid_from).'
                            );
                        }
                    } catch (\Throwable $e) {
                        // Validasi format tanggal sudah ditangani oleh aturan 'date'
                    }
                }
            }
        });
    }
}
