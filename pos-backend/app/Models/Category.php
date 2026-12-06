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
 * schema="Category",
 * type="object",
 * title="Category",
 * @OA\Property(property="id", type="integer", readOnly=true, example=1),
 * @OA\Property(property="name", type="string", example="Minuman Dingin"),
 * @OA\Property(property="description", type="string", nullable=true, example="Berbagai macam minuman dingin dan segar.")
 * )
 */
class Category extends Model
{
    use BelongsToStore;
    use HasFactory, SoftDeletes, LogsActivity;
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['name', 'description'])
            ->setDescriptionForEvent(fn(string $eventName) => "Kategori ini telah di-{$eventName}")
            ->useLogName('Category');
    }
    public function products()
    {
        return $this->hasMany(Product::class);
    }
    protected $guarded = [];
}
