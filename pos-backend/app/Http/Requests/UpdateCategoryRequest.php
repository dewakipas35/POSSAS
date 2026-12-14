<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class UpdateCategoryRequest extends FormRequest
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
        $routeCategory = $this->route('category');
        $categoryModel = $routeCategory instanceof \App\Models\Category
            ? $routeCategory
            : ($routeCategory !== null ? \App\Models\Category::find($routeCategory) : null);
        $categoryId = $categoryModel?->id ?? (is_scalar($routeCategory) ? $routeCategory : null);
        $storeId = $categoryModel?->store_id ?? Auth::user()?->store_id;

        return [
            'name' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('categories', 'name')
                    ->ignore($categoryId)
                    ->where(fn ($q) => $q->where('store_id', $storeId)->whereNull('deleted_at')),
            ],
            'description' => 'sometimes|nullable|string|max:2000',
        ];
    }
}
