<?php

use App\Models\Sale;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('sales')) {
            return;
        }

        if (!Schema::hasColumn('sales', 'gateway_refund_journaled_amount')) {
            Schema::table('sales', function (Blueprint $table) {
                $afterCol = Schema::hasColumn('sales', 'gateway_refunded_amount') ? 'gateway_refunded_amount' : 'final_amount';
                $table->decimal('gateway_refund_journaled_amount', 15, 2)->default(0)->after($afterCol);
            });
        }

        // Backfill sale lama yang sudah memiliki gateway_refunded_amount > 0 dan gateway_refund_journaled_amount == 0:
        // Jumlahkan kredit Bank (1102) / Kas (1101) dari jurnal refund/chargeback gateway untuk sale tersebut.
        if (
            Schema::hasColumn('sales', 'gateway_refunded_amount')
            && Schema::hasTable('journal_entries')
            && Schema::hasTable('accounts')
        ) {
            $legacyRefundedSales = DB::table('sales')
                ->where('gateway_refunded_amount', '>', 0)
                ->where('gateway_refund_journaled_amount', '<=', 0)
                ->get(['id', 'store_id', 'payment_status', 'gateway_refunded_amount']);

            foreach ($legacyRefundedSales as $sale) {
                $bankAccountIds = DB::table('accounts')
                    ->where('store_id', $sale->store_id)
                    ->whereIn('code', ['1102', '1101'])
                    ->pluck('id')
                    ->all();

                $journaledSum = 0.0;
                if (!empty($bankAccountIds)) {
                    $journaledSum = round((float) DB::table('journal_entries')
                        ->where('store_id', $sale->store_id)
                        ->where('journalable_type', Sale::class)
                        ->where('journalable_id', $sale->id)
                        ->whereIn('account_id', $bankAccountIds)
                        ->where('credit', '>', 0)
                        ->where(function ($q) {
                            $q->where('description', 'like', 'Refund %')
                                ->orWhere('description', 'like', 'Chargeback %');
                        })
                        ->sum('credit'), 2);
                }

                if ($journaledSum > 0) {
                    DB::table('sales')
                        ->where('id', $sale->id)
                        ->update(['gateway_refund_journaled_amount' => $journaledSum]);
                } else {
                    Log::info('Migrasi gateway_refund_journaled_amount: jurnal refund gateway eksisting tidak dapat ditentukan, diset 0.', [
                        'sale_id' => $sale->id,
                        'store_id' => $sale->store_id,
                        'payment_status' => $sale->payment_status,
                        'gateway_refunded_amount' => (float) $sale->gateway_refunded_amount,
                    ]);
                }
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('sales') && Schema::hasColumn('sales', 'gateway_refund_journaled_amount')) {
            Schema::table('sales', function (Blueprint $table) {
                $table->dropColumn('gateway_refund_journaled_amount');
            });
        }
    }
};
