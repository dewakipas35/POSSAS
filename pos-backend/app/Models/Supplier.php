<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\Activitylog\Traits\LogsActivity;
use Spatie\Activitylog\LogOptions;
use OpenApi\Annotations as OA;

class Supplier extends Model
{
    use BelongsToStore;
    /**
     * @OA\Schema(
     * schema="Supplier",
     * type="object",
     * @OA\Property(property="id", type="integer", readOnly=true, example=1),
     * @OA\Property(property="name", type="string", example="Supplier Kopi Nusantara"),
     * @OA\Property(property="contact_person", type="string", nullable=true, example="Budi Santoso"),
     * @OA\Property(property="phone", type="string", nullable=true, example="081234567890"),
     * @OA\Property(property="address", type="string", nullable=true, example="Jl. Kopi No. 1, Jakarta")
     * )
     */
    use HasFactory, SoftDeletes, LogsActivity;
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['name', 'contact_person', 'phone', 'address'])
            ->setDescriptionForEvent(fn(string $eventName) => "Supplier ini telah di-{$eventName}")
            ->useLogName('Supplier');
    }


    protected $guarded = [];

    public function productPlannings()
    {
        return $this->hasMany(ProductPlanning::class);
    }
}
