<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Spatie\Activitylog\Traits\LogsActivity;
use Spatie\Activitylog\LogOptions;

class Material extends Model
{
    use BelongsToStore;
    use HasFactory, LogsActivity;
    protected $guarded = [];

    public function supplier()
{
    return $this->belongsTo(\App\Models\Supplier::class);
}
    public function stockMovements()
    {
        return $this->morphMany(StockMovement::class, 'stockable');
    }
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['name', 'cost', 'stock'])
            ->setDescriptionForEvent(fn(string $eventName) => "Bahan baku ini telah di-{$eventName}");
    }
}