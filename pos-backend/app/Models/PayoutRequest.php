<?php

namespace App\Models;

use App\Traits\BelongsToStore;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class PayoutRequest extends Model
{
    use HasFactory, BelongsToStore;

    public const TYPE_PLATFORM_DEVELOPER = 'platform_developer';
    public const TYPE_STORE_CUSTOM = 'store_custom';

    protected $fillable = [
        'store_id',
        'user_id',
        'amount',
        'fee_amount',
        'net_amount',
        'bank_name',
        'account_number',
        'account_holder',
        'status',
        'payout_type',
        'idempotency_key',
        'iris_reference_no',
        'reference_note',
        'processed_by',
        'processed_at',
        'archived_at',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'fee_amount' => 'decimal:2',
        'net_amount' => 'decimal:2',
        'processed_at' => 'datetime',
        'archived_at' => 'datetime',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function processor()
    {
        return $this->belongsTo(User::class, 'processed_by');
    }

    public function journalEntries()
    {
        return $this->morphMany(JournalEntry::class, 'journalable');
    }
}
