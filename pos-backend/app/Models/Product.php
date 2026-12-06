<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\Activitylog\Traits\LogsActivity;
use Spatie\Activitylog\LogOptions;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="Product",
 * type="object",
 * @OA\Property(property="id", type="integer", readOnly=true, example=1),
 * @OA\Property(property="name", type="string", example="Kopi Susu"),
 * @OA\Property(property="description", type="string", nullable=true, example="Kopi susu gula aren"),
 * @OA\Property(property="price", type="number", format="float", example=18000),
 * @OA\Property(property="cost", type="number", format="float", example=10000),
 * @OA\Property(property="stock", type="integer", example=100),
 * @OA\Property(property="created_at", type="string", format="date-time", readOnly=true),
 * @OA\Property(property="category", ref="#/components/schemas/Category")
 * )
 */
class Product extends Model
{
    use BelongsToStore;
    use HasFactory, SoftDeletes, LogsActivity;

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['name', 'price', 'cost', 'stock'])
            ->setDescriptionForEvent(fn(string $eventName) => "Produk ini telah di-{$eventName}") // Deskripsi log
            ->useLogName('Product');
    }
    public function category()
    {
        return $this->belongsTo(Category::class);
    }
    public function stockMovements()
    {
        return $this->morphMany(StockMovement::class, 'stockable');
    }
    public function stockAdjustments()
    {
        return $this->hasMany(StockAdjustment::class);
    }
    public function purchaseDetails()
    {
        return $this->morphMany(ProductPlanningDetail::class, 'purchasable');
    }
    public function saleDetails()
    {
        return $this->hasMany(SaleDetail::class);
    }
    protected $guarded = [];
}
