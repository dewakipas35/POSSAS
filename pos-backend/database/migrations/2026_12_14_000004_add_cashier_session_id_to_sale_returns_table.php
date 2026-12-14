<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('sale_returns') && !Schema::hasColumn('sale_returns', 'cashier_session_id')) {
            Schema::table('sale_returns', function (Blueprint $table) {
                $table->foreignId('cashier_session_id')
                    ->nullable()
                    ->after('user_id')
                    ->constrained('cashier_sessions')
                    ->nullOnDelete();
                $table->index(['store_id', 'cashier_session_id'], 'sale_returns_store_session_idx');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('sale_returns') && Schema::hasColumn('sale_returns', 'cashier_session_id')) {
            Schema::table('sale_returns', function (Blueprint $table) {
                $table->dropIndex('sale_returns_store_session_idx');
                $table->dropForeign(['cashier_session_id']);
                $table->dropColumn('cashier_session_id');
            });
        }
    }
};
