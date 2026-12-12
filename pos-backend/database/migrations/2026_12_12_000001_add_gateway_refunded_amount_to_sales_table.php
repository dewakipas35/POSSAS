<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('sales') && !Schema::hasColumn('sales', 'gateway_refunded_amount')) {
            Schema::table('sales', function (Blueprint $table) {
                $table->decimal('gateway_refunded_amount', 15, 2)->default(0)->after('final_amount');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('sales') && Schema::hasColumn('sales', 'gateway_refunded_amount')) {
            Schema::table('sales', function (Blueprint $table) {
                $table->dropColumn('gateway_refunded_amount');
            });
        }
    }
};
