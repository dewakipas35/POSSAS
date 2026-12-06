<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="ProductPlanning",
 * type="object"
 * )
 */
class ProductPlanning extends Model // Nama class diubah
{
    use BelongsToStore;
    use HasFactory, SoftDeletes;
    protected $table = 'product_plannings'; // Secara eksplisit definisikan nama tabel baru
    protected $guarded = [];

    public function supplier()
    {
        return $this->belongsTo(Supplier::class, 'supplier_id');
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    // Nama relasi tetap 'details'
    public function details()
    {
        // Arahkan ke model detail yang baru
        return $this->hasMany(ProductPlanningDetail::class, 'product_planning_id');
    }

    public function stockMovements()
    {
        return $this->morphMany(StockMovement::class, 'sourceable');
    }

    public function returns()
    {
        return $this->hasMany(PurchaseReturn::class, 'product_planning_id');
    }

    protected $appends = ['total_returned_amount', 'net_total_amount'];

    public function getTotalReturnedAmountAttribute()
    {
        if ($this->relationLoaded('returns')) {
            return (float) $this->returns->sum('total_amount');
        }
        return (float) ($this->returns()->sum('total_amount') ?? 0);
    }

    public function getNetTotalAmountAttribute()
    {
        return max(0, (float) $this->total_amount - $this->total_returned_amount);
    }
}
