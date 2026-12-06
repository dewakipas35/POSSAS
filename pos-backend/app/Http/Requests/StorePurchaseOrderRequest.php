<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;

class StorePurchaseOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Auth::user()->hasRole('Superadmin');
    }

    public function rules(): array
    {
        return [
            'supplier_id' => 'required|integer|exists:suppliers,id',
            'notes' => 'nullable|string',
            'details' => 'required|array|min:1', // Pastikan 'details' adalah array dan tidak kosong
            'details.*.product_id' => 'required|integer|exists:products,id', // Validasi setiap item di dalam array
            'details.*.quantity' => 'required|integer|min:1',
            'details.*.price_per_unit' => 'required|numeric|min:0',
        ];
    }
}
