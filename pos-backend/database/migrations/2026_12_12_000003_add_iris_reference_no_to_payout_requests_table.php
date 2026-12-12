<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('payout_requests') && !Schema::hasColumn('payout_requests', 'iris_reference_no')) {
            Schema::table('payout_requests', function (Blueprint $table) {
                $table->string('iris_reference_no', 100)->nullable()->index()->after('idempotency_key');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('payout_requests') && Schema::hasColumn('payout_requests', 'iris_reference_no')) {
            Schema::table('payout_requests', function (Blueprint $table) {
                $table->dropIndex(['iris_reference_no']);
                $table->dropColumn('iris_reference_no');
            });
        }
    }
};
