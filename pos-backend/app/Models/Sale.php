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

    /**
     * Pre-agregasi metadata rekonsiliasi ('origin', 'unbooked_gateway_refund', 'remaining_reversible')
     * dalam 2 batch query agar endpoint list maupun detail bebas N+1 dan konsisten dengan MidtransController::resolveSaleReconciliation().
     *
     * @param iterable<int, self> $sales
     */
    public static function attachReconciliationMetadata(iterable $sales): void
    {
        $collection = collect($sales)->filter(fn ($item) => $item instanceof self && !empty($item->id))->values();
        if ($collection->isEmpty()) {
            return;
        }

        $saleIds = $collection->pluck('id')->unique()->values()->all();

        $bookedSaleIds = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', self::class)
            ->whereIn('journalable_id', $saleIds)
            ->distinct()
            ->pluck('journalable_id')
            ->flip()
            ->all();

        $manualReturnsBySale = SaleReturn::withoutGlobalScopes()
            ->whereIn('sale_id', $saleIds)
            ->selectRaw('sale_id, COALESCE(SUM(total_refund_amount), 0) as total_manual_refund')
            ->groupBy('sale_id')
            ->pluck('total_manual_refund', 'sale_id')
            ->all();

        foreach ($collection as $sale) {
            $isBooked = isset($bookedSaleIds[$sale->id]);
            $saleFinal = round((float) ($sale->final_amount ?? 0), 2);
            $gatewayRefunded = round((float) ($sale->gateway_refunded_amount ?? 0), 2);
            $alreadyJournaled = round((float) ($sale->gateway_refund_journaled_amount ?? 0), 2);
            $existingManualRefunds = round((float) ($manualReturnsBySale[$sale->id] ?? 0), 2);

            $unbookedGatewayRefund = round(max(0.0, $gatewayRefunded - $alreadyJournaled), 2);
            $remainingReversible = $isBooked
                ? round(max(0.0, $saleFinal - $existingManualRefunds - $alreadyJournaled), 2)
                : round(max(0.0, $saleFinal - $alreadyJournaled), 2);

            $sale->setAttribute('origin', $isBooked ? 'booked' : 'unbooked');
            $sale->setAttribute('unbooked_gateway_refund', $unbookedGatewayRefund);
            $sale->setAttribute('remaining_reversible', $remainingReversible);
        }
    }
}
