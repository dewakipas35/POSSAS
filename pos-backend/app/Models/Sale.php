<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Spatie\Activitylog\Traits\LogsActivity;
use Spatie\Activitylog\LogOptions;

class Sale extends Model
{
    use BelongsToStore;
    use HasFactory, LogsActivity;
    protected $guarded = [];

    // TAMBAHKAN METHOD INI
    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function paymentMethod()
    {
        return $this->belongsTo(PaymentMethod::class);
    }

    public function details()
    {
        return $this->hasMany(SaleDetail::class);
    }
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['total_amount', 'final_amount', 'voucher_code'])
            ->setDescriptionForEvent(fn(string $eventName) => "Transaksi penjualan ini telah di-{$eventName}");
    }
    public function returns()
    {
        return $this->hasMany(SaleReturn::class);
    }

    public function journalEntries() {
        return $this->morphMany(\App\Models\JournalEntry::class, 'journalable');
    }
}
