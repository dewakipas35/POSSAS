<?php

namespace App\Console\Commands;

use App\Models\Sale;
use App\Services\PlatformFeeCalculator;
use Illuminate\Console\Command;

class BackfillSaleFees extends Command
{
    protected $signature = 'sales:backfill-fees {--dry-run : Simulasikan tanpa menulis perubahan ke database}';

    protected $description = 'Isi snapshot mdr_fee_amount dan platform_fee_amount untuk transaksi gateway lama yang belum memiliki snapshot fee.';

    public function handle(PlatformFeeCalculator $calculator): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $settings = $calculator->getSettings();

        $query = Sale::withoutGlobalScopes()
            ->where(function ($q) {
                $q->whereIn('payment_status', ['paid', 'completed'])
                  ->orWhere(function ($rq) {
                      $rq->whereIn('payment_status', ['refunded', 'chargeback'])
                         ->whereHas('journalEntries');
                  });
            })
            ->whereNotNull('midtrans_transaction_id')
            ->where('midtrans_transaction_id', '!=', '')
            ->whereHas('paymentMethod', fn ($pm) => $pm->withoutGlobalScopes()->where('is_gateway', true))
            ->where(function ($q) {
                $q->whereNull('mdr_fee_amount')
                  ->orWhereNull('platform_fee_amount');
            })
            ->orderBy('id');

        $totalMatched = (clone $query)->count();
        $updated = 0;
        $totalMdr = 0.0;
        $totalPlatform = 0.0;

        $query->chunkById(200, function ($sales) use ($calculator, $settings, $dryRun, &$updated, &$totalMdr, &$totalPlatform) {
            foreach ($sales as $sale) {
                $calc = $calculator->calculate(
                    (float) $sale->final_amount,
                    $sale->gateway_type ?? 'platform_developer',
                    $settings
                );

                $totalMdr += $calc['mdr_fee_amount'];
                $totalPlatform += $calc['platform_fee_amount'];
                $updated++;

                if (!$dryRun) {
                    $sale->mdr_fee_amount = $calc['mdr_fee_amount'];
                    $sale->platform_fee_amount = $calc['platform_fee_amount'];
                    $sale->save();
                }
            }
        });

        $modeLabel = $dryRun ? '[DRY-RUN]' : '[APPLIED]';
        $this->info("{$modeLabel} Backfill fee transaksi gateway selesai.");
        $this->line("  Tarif digunakan : MDR {$settings['midtrans_mdr_percent']}%, Platform {$settings['platform_fee_percent']}% + Rp {$settings['platform_fee_fixed']}");
        $this->line("  Total ditemukan : {$totalMatched}");
        $this->line("  Total diproses  : {$updated}");
        $this->line('  Total MDR       : Rp ' . number_format($totalMdr, 2, ',', '.'));
        $this->line('  Total Platform  : Rp ' . number_format($totalPlatform, 2, ',', '.'));

        return self::SUCCESS;
    }
}
