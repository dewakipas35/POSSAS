<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;

class AdjustStockRequest extends FormRequest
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
        $isMaterial = $this->is('*materials*') || $this->route('material') !== null;

        return [
            'new_stock' => $isMaterial
                ? ['required', 'numeric', 'min:0', 'max:100000000']
                : ['required', 'integer', 'min:0', 'max:100000000'],
            'notes' => ['required', 'string', 'min:5', 'max:1000'],
            'is_initial_stock' => ['sometimes', 'boolean'],
            'adjustment_reason' => ['sometimes', 'nullable', 'string', 'max:100'],
        ];
    }
}
