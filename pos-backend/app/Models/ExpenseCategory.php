<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="ExpenseCategory",
 * type="object",
 * @OA\Property(property="id", type="integer", readOnly=true, example=1),
 * @OA\Property(property="name", type="string", example="Biaya Toko")
 * )
 */
class ExpenseCategory extends Model
{
    use BelongsToStore;
    use HasFactory;
    public function expenses()
    {
        return $this->hasMany(Expense::class);
    }
    protected $guarded = [];
}
