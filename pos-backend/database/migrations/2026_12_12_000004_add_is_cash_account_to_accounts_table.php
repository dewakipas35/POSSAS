<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('accounts') && !Schema::hasColumn('accounts', 'is_cash_account')) {
            Schema::table('accounts', function (Blueprint $table) {
                $table->boolean('is_cash_account')->default(false)->after('type');
            });

            // Backfill satu kali:
            // - 1101 & 1102 -> true
            // - Aset (bukan 1103) dengan account_number terisi -> true
            // - 1103 & lainnya -> false (catat akun Aset 11xx tanpa account_number untuk ditinjau)
            DB::table('accounts')
                ->whereIn('type', ['Aset', 'asset'])
                ->whereIn('code', ['1101', '1102'])
                ->update(['is_cash_account' => true]);

            DB::table('accounts')
                ->whereIn('type', ['Aset', 'asset'])
                ->where('code', '!=', '1103')
                ->whereNotNull('account_number')
                ->where('account_number', '!=', '')
                ->update(['is_cash_account' => true]);

            DB::table('accounts')
                ->where('code', '1103')
                ->update(['is_cash_account' => false]);

            $needsReview = DB::table('accounts')
                ->whereIn('type', ['Aset', 'asset'])
                ->where('code', 'like', '11%')
                ->whereNotIn('code', ['1101', '1102', '1103'])
                ->where('is_cash_account', false)
                ->get(['id', 'store_id', 'code', 'name']);

            if ($needsReview->isNotEmpty()) {
                Log::info('Migrasi is_cash_account: akun Aset 11xx berikut diset false dan perlu ditinjau Superadmin.', [
                    'accounts' => $needsReview->toArray(),
                ]);
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('accounts') && Schema::hasColumn('accounts', 'is_cash_account')) {
            Schema::table('accounts', function (Blueprint $table) {
                $table->dropColumn('is_cash_account');
            });
        }
    }
};
