<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="CashierSession",
 * type="object",
 * @OA\Property(property="id", type="integer", example=1),
 * @OA\Property(property="cashier_name", type="string", example="Super Admin"),
 * @OA\Property(property="opening_balance", type="number", format="float", example=500000),
 * @OA\Property(property="closing_balance", type="number", format="float", example=525000),
 * @OA\Property(property="status", type="string", enum={"open", "closed"}, example="open"),
 * @OA\Property(property="opened_at", type="string", format="date-time"),
 * @OA\Property(property="closed_at", type="string", format="date-time", nullable=true)
 * )
 */
class CashierSession extends Model
{
    use BelongsToStore;
    use HasFactory;
    protected $guarded = [];

    /**
     * The attributes that should be cast.
     *
     * @var array
     */
    protected $casts = [
        'opened_at' => 'datetime',
        'closed_at' => 'datetime',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
    public function sales()
    {
        return $this->hasMany(Sale::class);
    }

    public function expenses()
    {
        return $this->hasMany(Expense::class);
    }

    public function journalEntries() {
        return $this->morphMany(\App\Models\JournalEntry::class, 'journalable');
    }
}
