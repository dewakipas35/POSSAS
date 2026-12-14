<?php

namespace App\Console\Commands;

use App\Http\Controllers\Api\PayoutController;
use App\Models\PayoutRequest;
use App\Services\MidtransIrisService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class SyncIrisPayouts extends Command
{
    protected $signature = 'payouts:sync-iris';

    protected $description = 'Sinkronkan status semua payout Midtrans IRIS berstatus processing melalui GET /payouts/{reference_no}.';

    public function handle(MidtransIrisService $irisService, PayoutController $payoutController): int
    {
        $payouts = PayoutRequest::withoutGlobalScopes()
            ->where('status', 'processing')
            ->whereNotNull('iris_reference_no')
            ->where('iris_reference_no', '!=', '')
            ->orderBy('id')
            ->get();

        $completed = 0;
        $rejected = 0;
        $stillProcessing = 0;
        $errors = 0;

        foreach ($payouts as $payout) {
            try {
                $res = $payoutController->syncSingleIrisPayout($payout, $irisService);
                $status = $res['payout']->status;
                if ($status === 'completed') {
                    $completed++;
                } elseif ($status === 'rejected') {
                    $rejected++;
                } elseif ($status === 'needs_reconciliation') {
                    $errors++;
                } else {
                    $stillProcessing++;
                }
                $this->line("  Payout #{$payout->id} ({$payout->iris_reference_no}) -> {$status}");
            } catch (\Throwable $e) {
                $errors++;
                Log::warning("payouts:sync-iris gagal untuk Payout #{$payout->id}: " . $e->getMessage());
                $this->warn("  Payout #{$payout->id} error: {$e->getMessage()}");
            }
        }

        $this->info("Sinkronisasi IRIS selesai. Completed: {$completed}, Rejected: {$rejected}, Processing: {$stillProcessing}, Error: {$errors}.");

        return $errors > 0 ? self::FAILURE : self::SUCCESS;
    }
}
