<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('sales')) {
            Schema::table('sales', function (Blueprint $table) {
                if (!Schema::hasColumn('sales', 'mdr_fee_amount')) {
                    $table->decimal('mdr_fee_amount', 15, 2)->nullable()->after('gateway_refunded_amount');
                }
                if (!Schema::hasColumn('sales', 'platform_fee_amount')) {
                    $table->decimal('platform_fee_amount', 15, 2)->nullable()->after('mdr_fee_amount');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('sales')) {
            Schema::table('sales', function (Blueprint $table) {
                $cols = array_values(array_filter(
                    ['platform_fee_amount', 'mdr_fee_amount'],
                    fn ($col) => Schema::hasColumn('sales', $col)
                ));
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};
