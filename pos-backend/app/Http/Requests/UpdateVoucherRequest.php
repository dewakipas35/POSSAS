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
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }
    protected ?\App\Models\Voucher $resolvedVoucher = null;

    protected function resolveVoucherModel(): ?\App\Models\Voucher
    {
        if ($this->resolvedVoucher !== null) {
            return $this->resolvedVoucher;
        }

        $routeVoucher = $this->route('voucher') ?? $this->voucher;
        if ($routeVoucher instanceof \App\Models\Voucher) {
            return $this->resolvedVoucher = $routeVoucher;
        }

        if ($routeVoucher !== null) {
            return $this->resolvedVoucher = \App\Models\Voucher::find($routeVoucher);
        }

        return null;
    }

    public function rules(): array
    {
        $voucherModel = $this->resolveVoucherModel();
        $voucherId = $voucherModel?->id ?? (is_object($this->voucher) ? $this->voucher->id : ($this->route('voucher') ?? $this->voucher));
        $storeId = $voucherModel?->store_id ?? Auth::user()?->store_id;

        return [
            'code' => [
                'sometimes',
                'required',
                'string',
                Rule::unique('vouchers', 'code')
                    ->ignore($voucherId)
                    ->where(fn ($q) => !empty($storeId) ? $q->where('store_id', $storeId) : $q->whereNull('store_id')),
            ],
            'type' => 'sometimes|required|string|in:fixed,percent',
            'value' => [
                'sometimes',
                'required',
                'numeric',
                'min:0',
                'max:999999999999',
                function ($attribute, $value, $fail) use ($voucherModel) {
                    $type = $this->input('type', $voucherModel?->type ?? 'fixed');
                    if ($type === 'percent' && (float) $value > 100) {
                        $fail('Diskon persentase tidak boleh lebih dari 100.');
                    }
                },
            ],
            'max_uses' => 'sometimes|nullable|integer|min:1',
            'valid_from' => 'sometimes|nullable|date',
            'valid_to' => array_values(array_filter([
                'sometimes',
                'nullable',
                'date',
                $this->filled('valid_from') ? 'after_or_equal:valid_from' : null,
            ])),
            'is_active' => 'sometimes|boolean',
        ];
    }

    public function withValidator($validator): void
    {
        $validator->after(function ($validator) {
            $voucherModel = $this->resolveVoucherModel();

            if (!$validator->errors()->has('value') && !$validator->errors()->has('type')) {
                $effectiveType = $this->input('type', $voucherModel?->type ?? 'fixed');
                $effectiveValue = (float) $this->input('value', $voucherModel?->value ?? 0);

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

                if (!empty($effectiveValidFrom) && !empty($effectiveValidTo)) {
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
