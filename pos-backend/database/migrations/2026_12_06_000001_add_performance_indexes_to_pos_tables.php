<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Daftar composite indexes untuk mempercepat query multi-tenant POS,
     * laporan akuntansi, rekonsiliasi sesi kasir, dan riwayat stok.
     *
     * @var array<string, array<string, array<int, string>>>
     */
    private array $indexes = [
        'sales' => [
            'idx_sales_store_created' => ['store_id', 'created_at'],
            'idx_sales_store_status' => ['store_id', 'payment_status'],
            'idx_sales_session_status' => ['cashier_session_id', 'payment_status'],
            'idx_sales_midtrans_order' => ['midtrans_order_id'],
        ],
        'sale_details' => [
            'idx_sale_details_sale_product' => ['sale_id', 'product_id'],
        ],
        'sale_returns' => [
            'idx_sale_returns_store_created' => ['store_id', 'created_at'],
            'idx_sale_returns_user_created' => ['user_id', 'created_at'],
            'idx_sale_returns_sale_id' => ['sale_id'],
        ],
        'sale_return_details' => [
            'idx_sale_return_details_return_product' => ['sale_return_id', 'product_id'],
        ],
        'journal_entries' => [
            'idx_journal_store_date' => ['store_id', 'date'],
            'idx_journal_account_date' => ['account_id', 'date'],
            'idx_journal_account_created' => ['account_id', 'created_at'],
            'idx_journal_morph' => ['journalable_type', 'journalable_id'],
        ],
        'stock_movements' => [
            'idx_stock_movements_stockable' => ['stockable_type', 'stockable_id', 'created_at'],
            'idx_stock_movements_sourceable' => ['sourceable_type', 'sourceable_id', 'movement_type'],
        ],
        'products' => [
            'idx_products_store_category' => ['store_id', 'category_id'],
            'idx_products_store_created' => ['store_id', 'created_at'],
        ],
        'cashier_sessions' => [
            'idx_cashier_sessions_user_status' => ['user_id', 'status'],
            'idx_cashier_sessions_store_status_opened' => ['store_id', 'status', 'opened_at'],
        ],
        'expenses' => [
            'idx_expenses_store_created' => ['store_id', 'created_at'],
            'idx_expenses_session_account' => ['cashier_session_id', 'account_id'],
        ],
        'payout_requests' => [
            'idx_payout_requests_store_status' => ['store_id', 'status'],
        ],
        'accounts' => [
            'idx_accounts_store_code' => ['store_id', 'code'],
            'idx_accounts_store_type' => ['store_id', 'type'],
        ],
        'product_plannings' => [
            'idx_product_plannings_store_status' => ['store_id', 'status'],
        ],
        'productions' => [
            'idx_productions_store_status_updated' => ['store_id', 'status', 'updated_at'],
        ],
    ];

    public function up(): void
    {
        foreach ($this->indexes as $tableName => $tableIndexes) {
            if (! Schema::hasTable($tableName)) {
                continue;
            }

            foreach ($tableIndexes as $indexName => $columns) {
                $allColumnsExist = true;
                foreach ($columns as $column) {
                    if (! Schema::hasColumn($tableName, $column)) {
                        $allColumnsExist = false;
                        break;
                    }
                }

                if (! $allColumnsExist || Schema::hasIndex($tableName, $indexName)) {
                    continue;
                }

                Schema::table($tableName, function (Blueprint $table) use ($columns, $indexName) {
                    $table->index($columns, $indexName);
                });
            }
        }
    }

    public function down(): void
    {
        foreach ($this->indexes as $tableName => $tableIndexes) {
            if (! Schema::hasTable($tableName)) {
                continue;
            }

            foreach ($tableIndexes as $indexName => $columns) {
                if (! Schema::hasIndex($tableName, $indexName)) {
                    continue;
                }

                Schema::table($tableName, function (Blueprint $table) use ($indexName) {
                    $table->dropIndex($indexName);
                });
            }
        }
    }
};
