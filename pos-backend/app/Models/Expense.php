<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="Expense",
 * type="object",
 * @OA\Property(property="id", type="integer", readOnly=true),
 * @OA\Property(property="category_name", type="string", readOnly=true, example="Biaya Toko"),
 * @OA\Property(property="amount", type="number", format="float", example=15000),
 * @OA\Property(property="description", type="string", example="Beli air galon"),
 * @OA\Property(property="recorded_by", type="string", readOnly=true, example="Kasir A"),
 * @OA\Property(property="recorded_at", type="string", format="date-time", readOnly=true)
 * )
 */
class Expense extends Model
{
    use BelongsToStore;
    use HasFactory;
    protected $guarded = [];

    public function expenseCategory()
    {
        return $this->belongsTo(ExpenseCategory::class);
    }

    // Kita juga tambahkan relasi ke user yang mencatat
    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function account()
    {
        return $this->belongsTo(Account::class);
    }

    public function journalEntries() {
        return $this->morphMany(\App\Models\JournalEntry::class, 'journalable');
    }
}
