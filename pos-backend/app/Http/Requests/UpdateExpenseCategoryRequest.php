<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class UpdateExpenseCategoryRequest extends FormRequest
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
        $routeCategory = $this->route('expense_category');
        $categoryModel = $routeCategory instanceof \App\Models\ExpenseCategory
            ? $routeCategory
            : ($routeCategory !== null && is_scalar($routeCategory) ? \App\Models\ExpenseCategory::find($routeCategory) : null);
        $categoryId = $categoryModel?->id ?? (is_scalar($routeCategory) ? $routeCategory : null);
        $storeId = $categoryModel?->store_id ?? Auth::user()?->store_id;

        return [
            'name' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('expense_categories', 'name')
                    ->ignore($categoryId)
                    ->where(fn ($q) => $q->where('store_id', $storeId)),
            ],
            'color' => 'nullable|string|max:50',
            'icon' => 'nullable|string|max:50',
        ];
    }
}
