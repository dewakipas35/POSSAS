<?php

namespace App\Console\Commands;

use App\Models\Sale;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class CancelOrphanGatewaySales extends Command
{
    protected $signature = 'sales:cancel-orphan-gateway-sales
                            {--minutes=10 : Usia minimum (menit) penjualan gateway pending tanpa midtrans_snap_token}';

    protected $description = 'Batalkan penjualan gateway pending tanpa midtrans_snap_token yang yatim lebih dari 10 menit agar kuota voucher kembali bebas.';

    public function handle(): int
    {
        $minutes = max(1, (int) $this->option('minutes'));
        $cutoff = now()->subMinutes($minutes);

        $candidateIds = Sale::withoutGlobalScopes()
            ->where('payment_status', 'pending')
            ->where(function ($q) {
                $q->whereNull('midtrans_snap_token')
                    ->orWhere('midtrans_snap_token', '');
            })
            ->where(function ($q) {
                $q->whereNotNull('gateway_type')
                    ->orWhereNotNull('midtrans_order_id')
                    ->orWhereHas('paymentMethod', fn ($pm) => $pm->withoutGlobalScopes()->where('is_gateway', true));
            })
            ->where('created_at', '<=', $cutoff)
            ->orderBy('id')
            ->pluck('id');

        $cancelledCount = 0;

        foreach ($candidateIds as $saleId) {
            DB::transaction(function () use ($saleId, $cutoff, &$cancelledCount) {
                $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->find($saleId);
                if (!$lockedSale) {
                    return;
                }

                // Re-cek seluruh kondisi di dalam lockForUpdate agar tidak membatalkan sale yang baru menerima token/lunas
                if ($lockedSale->payment_status !== 'pending') {
                    return;
                }

                if (!empty($lockedSale->midtrans_snap_token)) {
                    return;
                }

                if ($lockedSale->created_at && $lockedSale->created_at->gt($cutoff)) {
                    return;
                }

                $lockedSale->payment_status = 'cancelled';
                $lockedSale->save();
                $cancelledCount++;

                Log::warning('[ORPHAN_GATEWAY_SALE_CANCELLED] Penjualan gateway pending tanpa snap token dibatalkan otomatis.', [
                    'sale_id' => $lockedSale->id,
                    'store_id' => $lockedSale->store_id,
                    'order_id' => $lockedSale->midtrans_order_id,
                    'voucher_code' => $lockedSale->voucher_code,
                    'created_at' => optional($lockedSale->created_at)->toIso8601String(),
                ]);
            });
        }

        $this->info("Selesai: {$cancelledCount} penjualan gateway yatim dibatalkan.");

        return self::SUCCESS;
    }
}
