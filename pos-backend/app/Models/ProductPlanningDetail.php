<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="ProductPlanningDetail",
 * type="object"
 * )
 */
class ProductPlanningDetail extends Model // Nama class diubah
{
    use HasFactory;
    protected $table = 'product_planning_details'; // Definisikan nama tabel baru
    protected $guarded = [];

    // Nama relasi diubah
    public function productPlanning()
    {
        // Arahkan ke model utama yang baru dan foreign key yang baru
        return $this->belongsTo(ProductPlanning::class, 'product_planning_id');
    }

    public function purchasable()
    {
        return $this->morphTo();
    }
}
