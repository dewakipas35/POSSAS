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
        return [
            'new_stock' => 'required|numeric|min:0',
            'notes' => 'required|string|min:5',
        ];
    }
}
