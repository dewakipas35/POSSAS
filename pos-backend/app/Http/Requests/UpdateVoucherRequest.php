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
    public function rules(): array
    {
        $voucherId = is_object($this->voucher) ? $this->voucher->id : ($this->route('voucher') instanceof \App\Models\Voucher ? $this->route('voucher')->id : $this->route('voucher') ?? $this->voucher);
        $voucherModel = is_object($this->voucher) ? $this->voucher : \App\Models\Voucher::find($voucherId);
        $storeId = Auth::user()->store_id;

        return [
            'code' => [
                'sometimes',
                'required',
                'string',
                Rule::unique('vouchers', 'code')
                    ->ignore($voucherId)
                    ->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'type' => 'sometimes|required|string|in:fixed,percent',
            'value' => [
                'sometimes',
                'required',
                'numeric',
                'min:0',
                function ($attribute, $value, $fail) use ($voucherModel) {
                    $type = request('type') ?? ($voucherModel ? $voucherModel->type : 'fixed');
                    if ($type === 'percent' && $value > 100) {
                        $fail('Diskon persentase tidak boleh lebih dari 100.');
                    }
                },
            ],
            'max_uses' => 'sometimes|nullable|integer|min:1',
            'valid_from' => 'sometimes|nullable|date',
            'valid_to' => 'sometimes|nullable|date|after_or_equal:valid_from',
            'is_active' => 'sometimes|boolean',
        ];
    }
}
