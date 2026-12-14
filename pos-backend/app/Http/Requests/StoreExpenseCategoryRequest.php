<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreExpenseCategoryRequest extends FormRequest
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
        $storeId = Auth::user()?->store_id;

        return [
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('expense_categories', 'name')->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'color' => 'nullable|string|max:50',
            'icon' => 'nullable|string|max:50',
        ];
    }
}
