<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProductResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'description' => $this->description,
            'price' => (float) $this->price,
            'cost' => $this->when(
                $request->user()?->hasAnyRole(['Superadmin', 'Developer']) ?? false,
                (float) $this->cost
            ),

            'stock' => (int) $this->stock,
            'image' => $this->image ? asset('storage/' . $this->image) : null,
            'category_id' => $this->category_id,
            'created_at' => $this->created_at,
            'category' => new CategoryResource($this->whenLoaded('category')),
        ];
    }
}
