<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="PurchaseOrder",
 * type="object",
 * @OA\Property(property="id", type="integer", readOnly=true),
 * @OA\Property(property="po_number", type="string", readOnly=true),
 * @OA\Property(property="total_amount", type="number", format="float", readOnly=true),
 * @OA\Property(property="status", type="string", readOnly=true, example="pending"),
 * @OA\Property(property="notes", type="string", nullable=true),
 * @OA\Property(property="created_at", type="string", format="date-time", readOnly=true),
 * @OA\Property(property="supplier", ref="#/components/schemas/Supplier"),
 * @OA\Property(property="user", ref="#/components/schemas/User"),
 * @OA\Property(
 * property="details",
 * type="array",
 * @OA\Items(ref="#/components/schemas/PurchaseOrderDetail")
 * )
 * )
 */
class PurchaseOrder extends Model
{
    use BelongsToStore;
    use HasFactory, SoftDeletes;
    protected $guarded = [];

    public function supplier()
    {
        return $this->belongsTo(Supplier::class, 'supplier_id');
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function details()
    {
        return $this->hasMany(PurchaseOrderDetail::class);
    }
    public function stockMovements()
    {
        // Satu PO bisa menjadi sumber dari banyak pergerakan stok
        return $this->morphMany(StockMovement::class, 'sourceable');
    }
}
