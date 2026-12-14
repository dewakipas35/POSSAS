<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="SaleReturnDetail",
 * type="object",
 * @OA\Property(property="product_name", type="string", readOnly=true, example="Es Teh Manis"),
 * @OA\Property(property="quantity", type="integer", example=1),
 * @OA\Property(property="price_per_unit", type="number", format="float", readOnly=true, example=5000),
 * @OA\Property(property="subtotal", type="number", format="float", readOnly=true, example=5000)
 * )
 */
class SaleReturnDetail extends Model
{
    use HasFactory;
    protected $guarded = [];

    public function saleReturn()
    {
        return $this->belongsTo(SaleReturn::class);
    }

    public function product()
    {
        return $this->belongsTo(Product::class)->withTrashed();
    }
}
