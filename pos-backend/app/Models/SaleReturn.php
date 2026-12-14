<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="SaleReturn",
 * type="object",
 * @OA\Property(property="id", type="integer", readOnly=true),
 * @OA\Property(property="original_sale_id", type="integer", readOnly=true),
 * @OA\Property(property="total_refund_amount", type="number", format="float", readOnly=true),
 * @OA\Property(property="processed_by", type="string", readOnly=true, example="Super Admin"),
 * @OA\Property(property="return_time", type="string", format="date-time", readOnly=true),
 * @OA\Property(
 * property="details",
 * type="array",
 * @OA\Items(ref="#/components/schemas/SaleReturnDetail")
 * )
 * )
 */
class SaleReturn extends Model
{
    use BelongsToStore;
    use HasFactory;

    protected $fillable = [
        'store_id',
        'sale_id',
        'user_id',
        'cashier_session_id',
        'total_refund_amount',
        'notes',
    ];

    public function sale()
    {
        return $this->belongsTo(Sale::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    public function cashierSession()
    {
        return $this->belongsTo(CashierSession::class);
    }

    public function details()
    {
        return $this->hasMany(SaleReturnDetail::class);
    }

    public function journalEntries() {
        return $this->morphMany(\App\Models\JournalEntry::class, 'journalable');
    }
}
