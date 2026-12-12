<?php

namespace App\Models;

use App\Traits\BelongsToStore;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class StockMovement extends Model
{
    use HasFactory, BelongsToStore;
    protected $guarded = [];

    public function stockable()
    {
        return $this->morphTo();
    }

    public function sourceable()
    {
        return $this->morphTo();
    }
}
