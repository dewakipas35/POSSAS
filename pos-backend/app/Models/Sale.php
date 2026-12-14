<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Spatie\Activitylog\Traits\LogsActivity;
use Spatie\Activitylog\LogOptions;

class Sale extends Model
{
    use BelongsToStore;
    use HasFactory, LogsActivity;
    protected $guarded = [];

    /**
     * Metadata rekonsiliasi non-atribut (tidak disimpan ke $attributes sehingga getDirty() tetap bersih dan save() aman).
     *
     * @var array{origin: string, unbooked_gateway_refund: float, remaining_reversible: float}|null
     */
    public ?array $reconciliationMeta = null;

    protected $appends = [
        'origin',
        'unbooked_gateway_refund',
        'remaining_reversible',
    ];

    protected function origin(): Attribute
    {
        return Attribute::get(fn (): ?string => $this->reconciliationMeta['origin'] ?? null);
    }

    protected function unbookedGatewayRefund(): Attribute
    {
        return Attribute::get(fn (): ?float => $this->reconciliationMeta['unbooked_gateway_refund'] ?? null);
    }

    protected function remainingReversible(): Attribute
    {
        return Attribute::get(fn (): ?float => $this->reconciliationMeta['remaining_reversible'] ?? null);
    }

    // TAMBAHKAN METHOD INI
    public function user()
    {
        return $this->belongsTo(User::class)->withTrashed();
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
     * dalam 2 batch query HANYA untuk transaksi berstatus needs_reconciliation (kecuali $force = true,
     * mis. pada respons resolve-reconciliation) dan menyimpannya pada properti non-atribut $reconciliationMeta.
     *
     * @param iterable<int, self> $sales
     */
    public static function attachReconciliationMetadata(iterable $sales, bool $force = false): void
    {
        $allSales = collect($sales)->filter(fn ($item) => $item instanceof self)->values();
        foreach ($allSales as $sale) {
            $sale->reconciliationMeta = null;
        }

        $targetSales = $allSales
            ->filter(fn (self $sale) => !empty($sale->id) && ($force || $sale->payment_status === 'needs_reconciliation'))
            ->values();

        if ($targetSales->isEmpty()) {
            return;
        }

        $saleIds = $targetSales->pluck('id')->unique()->values()->all();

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

        foreach ($targetSales as $sale) {
            $isBooked = isset($bookedSaleIds[$sale->id]);
            $saleFinal = round((float) ($sale->final_amount ?? 0), 2);
            $gatewayRefunded = round((float) ($sale->gateway_refunded_amount ?? 0), 2);
            $alreadyJournaled = round((float) ($sale->gateway_refund_journaled_amount ?? 0), 2);
            $existingManualRefunds = round((float) ($manualReturnsBySale[$sale->id] ?? 0), 2);

            $unbookedGatewayRefund = round(max(0.0, $gatewayRefunded - $alreadyJournaled), 2);
            $remainingReversible = $isBooked
                ? round(max(0.0, $saleFinal - $existingManualRefunds - $alreadyJournaled), 2)
                : round(max(0.0, $saleFinal - $alreadyJournaled), 2);

            $sale->reconciliationMeta = [
                'origin' => $isBooked ? 'booked' : 'unbooked',
                'unbooked_gateway_refund' => $unbookedGatewayRefund,
                'remaining_reversible' => $remainingReversible,
            ];
        }
    }
}
