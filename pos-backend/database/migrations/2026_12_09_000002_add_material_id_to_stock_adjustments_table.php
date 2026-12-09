<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('stock_adjustments')) {
            return;
        }

        Schema::table('stock_adjustments', function (Blueprint $table) {
            if (Schema::hasColumn('stock_adjustments', 'product_id')) {
                $table->unsignedBigInteger('product_id')->nullable()->change();
            }

            if (!Schema::hasColumn('stock_adjustments', 'material_id')) {
                $table->foreignId('material_id')
                    ->nullable()
                    ->after('product_id')
                    ->constrained('materials')
                    ->nullOnDelete();
            }

            if (Schema::hasColumn('stock_adjustments', 'previous_stock')) {
                $table->decimal('previous_stock', 15, 2)->change();
            }

            if (Schema::hasColumn('stock_adjustments', 'new_stock')) {
                $table->decimal('new_stock', 15, 2)->change();
            }
        });
    }

    public function down(): void
    {
        if (!Schema::hasTable('stock_adjustments')) {
            return;
        }

        Schema::table('stock_adjustments', function (Blueprint $table) {
            if (Schema::hasColumn('stock_adjustments', 'material_id')) {
                $table->dropConstrainedForeignId('material_id');
            }
        });
    }
};
