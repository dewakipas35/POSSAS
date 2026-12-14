<?php
// app/Http/Requests/UpdateProductRequest.php
namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

class UpdateProductRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return Auth::user()->hasAnyRole(['Superadmin', 'Developer']);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $routeProduct = $this->route('product');
        $productModel = $routeProduct instanceof \App\Models\Product
            ? $routeProduct
            : ($routeProduct !== null ? \App\Models\Product::find($routeProduct) : null);
        $storeId = $productModel?->store_id ?? Auth::user()?->store_id;

        return [
            'name' => 'sometimes|required|string|max:255',
            'description' => 'sometimes|nullable|string|max:2000',
            'price' => 'sometimes|required|numeric|min:1|max:999999999999',
            'category_id' => [
                'nullable',
                'integer',
                Rule::exists('categories', 'id')->where(fn ($q) => $q->where('store_id', $storeId)->whereNull('deleted_at')),
            ],
            'cost' => 'sometimes|required|numeric|min:0|max:999999999999',
            'image' => 'nullable|image|mimes:jpeg,png,jpg,gif,webp|max:2048',
        ];
    }
}
