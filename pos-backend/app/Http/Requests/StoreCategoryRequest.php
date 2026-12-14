<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class StoreCategoryRequest extends FormRequest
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
        $storeId = Auth::user()?->store_id;

        return [
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('categories', 'name')->where(fn ($q) => $q->where('store_id', $storeId)->whereNull('deleted_at')),
            ],
            'description' => 'nullable|string|max:2000',
        ];
    }
}
