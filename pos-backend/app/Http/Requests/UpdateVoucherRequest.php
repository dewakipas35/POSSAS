<?php

namespace App\Http\Requests;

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
            if ($validator->errors()->has('value') || $validator->errors()->has('type')) {
                return;
            }

            $voucherModel = $this->resolveVoucherModel();
            $effectiveType = $this->input('type', $voucherModel?->type ?? 'fixed');
            $effectiveValue = (float) $this->input('value', $voucherModel?->value ?? 0);

            if ($effectiveType === 'percent' && $effectiveValue > 100) {
                $validator->errors()->add('value', 'Diskon persentase tidak boleh lebih dari 100.');
            }
        });
    }
}
