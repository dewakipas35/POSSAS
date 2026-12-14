<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="SaleDetail",
 * type="object",
 * @OA\Property(property="product_name", type="string", example="Es Teh Manis"),
 * @OA\Property(property="quantity", type="integer", example=2),
 * @OA\Property(property="price_per_unit", type="number", format="float", example=5000),
 * @OA\Property(property="subtotal", type="number", format="float", example=10000)
 * )
 */
class SaleDetail extends Model
{
    use HasFactory;
    protected $guarded = [];

    public function sale()
    {
        return $this->belongsTo(Sale::class);
    }

    public function product()
    {
        return $this->belongsTo(Product::class)->withTrashed();
    }
}
