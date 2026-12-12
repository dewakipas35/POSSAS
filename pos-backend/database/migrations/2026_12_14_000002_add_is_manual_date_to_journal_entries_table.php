<?php

use App\Models\Account;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('journal_entries') && !Schema::hasColumn('journal_entries', 'is_manual_date')) {
            Schema::table('journal_entries', function (Blueprint $table) {
                $table->boolean('is_manual_date')->default(false)->after('date');
            });

            // Backfill historis entri penyetoran PPN manual (TaxPaymentController) agar tetap dikecualikan
            // dari recompute tanggal otomatis tanpa mengganggu jurnal otomatis ProfitAllocation (yang juga Account::class).
            DB::table('journal_entries')
                ->where('journalable_type', Account::class)
                ->where('description', 'like', 'Penyetoran PPN ke Kas Negara%')
                ->update(['is_manual_date' => true]);
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('journal_entries') && Schema::hasColumn('journal_entries', 'is_manual_date')) {
            Schema::table('journal_entries', function (Blueprint $table) {
                $table->dropColumn('is_manual_date');
            });
        }
    }
};
