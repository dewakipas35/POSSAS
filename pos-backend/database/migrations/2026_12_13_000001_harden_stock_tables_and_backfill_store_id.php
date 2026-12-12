<?php

use App\Models\Material;
use App\Models\Product;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('stock_movements')) {
            if (Schema::hasColumn('stock_movements', 'store_id')) {
                DB::update("
                    UPDATE stock_movements
                    SET store_id = (
                        SELECT products.store_id
                        FROM products
                        WHERE products.id = stock_movements.stockable_id
                    )
                    WHERE stock_movements.store_id IS NULL
                      AND stock_movements.stockable_type = ?
                ", [Product::class]);

                DB::update("
                    UPDATE stock_movements
                    SET store_id = (
                        SELECT materials.store_id
                        FROM materials
                        WHERE materials.id = stock_movements.stockable_id
                    )
                    WHERE stock_movements.store_id IS NULL
                      AND stock_movements.stockable_type = ?
                ", [Material::class]);
            }

            if (Schema::hasColumn('stock_movements', 'quantity')) {
                Schema::table('stock_movements', function (Blueprint $table) {
                    $table->decimal('quantity', 15, 4)->change();
                });
            }
        }

        if (Schema::hasTable('stock_adjustments')) {
            if (Schema::hasColumn('stock_adjustments', 'store_id')) {
                DB::statement("
                    UPDATE stock_adjustments
                    SET store_id = (
                        SELECT products.store_id
                        FROM products
                        WHERE products.id = stock_adjustments.product_id
                    )
                    WHERE stock_adjustments.store_id IS NULL
                      AND stock_adjustments.product_id IS NOT NULL
                ");

                if (Schema::hasColumn('stock_adjustments', 'material_id')) {
                    DB::statement("
                        UPDATE stock_adjustments
                        SET store_id = (
                            SELECT materials.store_id
                            FROM materials
                            WHERE materials.id = stock_adjustments.material_id
                        )
                        WHERE stock_adjustments.store_id IS NULL
                          AND stock_adjustments.material_id IS NOT NULL
                    ");
                }
            }

            Schema::table('stock_adjustments', function (Blueprint $table) {
                if (Schema::hasColumn('stock_adjustments', 'previous_stock')) {
                    $table->decimal('previous_stock', 15, 4)->change();
                }
                if (Schema::hasColumn('stock_adjustments', 'new_stock')) {
                    $table->decimal('new_stock', 15, 4)->change();
                }
            });
        }
    }

    public function down(): void
    {
        // Preserving precision & backfilled store_id is non-destructive; no downgrade needed.
    }
};
