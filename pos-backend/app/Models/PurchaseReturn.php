<?php

namespace App\Models;

use App\Traits\BelongsToStore;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class PurchaseReturn extends Model
{
    use HasFactory, SoftDeletes, BelongsToStore;

    protected $table = 'purchase_returns';
    protected $guarded = [];

    public function productPlanning()
    {
        return $this->belongsTo(ProductPlanning::class, 'product_planning_id');
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function details()
    {
        return $this->hasMany(PurchaseReturnDetail::class, 'purchase_return_id');
    }

    public function stockMovements()
    {
        return $this->morphMany(StockMovement::class, 'sourceable');
    }
}
