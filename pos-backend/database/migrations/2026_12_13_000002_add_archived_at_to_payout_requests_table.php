<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('payout_requests') && !Schema::hasColumn('payout_requests', 'archived_at')) {
            Schema::table('payout_requests', function (Blueprint $table) {
                $table->timestamp('archived_at')->nullable()->after('processed_at');
                $table->index(['store_id', 'archived_at'], 'payout_requests_store_archived_idx');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('payout_requests') && Schema::hasColumn('payout_requests', 'archived_at')) {
            Schema::table('payout_requests', function (Blueprint $table) {
                $table->dropIndex('payout_requests_store_archived_idx');
                $table->dropColumn('archived_at');
            });
        }
    }
};
