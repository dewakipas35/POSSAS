<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="PurchaseOrderDetail",
 * type="object",
 * @OA\Property(property="product_name", type="string", readOnly=true, example="Es Teh Manis"),
 * @OA\Property(property="quantity", type="integer", example=10),
 * @OA\Property(property="price_per_unit", type="number", format="float", example=4500),
 * @OA\Property(property="subtotal", type="number", format="float", readOnly=true, example=45000)
 * )
 */
class PurchaseOrderDetail extends Model
{
    use HasFactory;
    protected $guarded = [];

    public function purchaseOrder()
    {
        return $this->belongsTo(PurchaseOrder::class);
    }

    public function product()
    {
        return $this->belongsTo(Product::class);
    }
}
