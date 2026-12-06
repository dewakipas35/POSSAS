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
        $categoryId = is_object($this->category) ? $this->category->id : ($this->route('category') instanceof \App\Models\Category ? $this->route('category')->id : $this->route('category') ?? $this->category);
        $storeId = Auth::user()->store_id;

        return [
            'name' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('categories', 'name')
                    ->ignore($categoryId)
                    ->where(fn($q) => $q->where('store_id', $storeId)),
            ],
            'description' => 'sometimes|nullable|string',
        ];
    }
}
