<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. Buat Tabel stores jika belum ada
        if (!Schema::hasTable('stores')) {
            Schema::create('stores', function (Blueprint $table) {
                $table->id();
                $table->string('name');
                $table->string('slug')->unique();
                $table->string('address')->nullable();
                $table->string('phone')->nullable();
                $table->text('logo')->nullable();
                $table->string('payout_bank_name')->nullable();
                $table->string('payout_account_number')->nullable();
                $table->string('payout_account_holder')->nullable();
                $table->decimal('tax_rate_percent', 5, 2)->default(11.00);
                $table->string('receipt_footer')->nullable();
                $table->string('status')->default('active'); // active, inactive, suspended
                $table->timestamps();
            });
        }

        // 2. Daftar seluruh tabel yang memerlukan pemisahan multi-tenant (store_id)
        $tenantTables = [
            'users',
            'products',
            'categories',
            'materials',
            'suppliers',
            'product_plannings',
            'production_materials',
            'productions',
            'purchase_orders',
            'purchase_order_details',
            'vouchers',
            'expense_categories',
            'expenses',
            'payment_methods',
            'accounts',
            'journal_entries',
            'capital_deposits',
            'cashier_sessions',
            'sales',
            'sale_details',
            'sale_returns',
            'sale_return_details',
            'stock_adjustments',
            'stock_movements',
            'settings',
        ];

        // 3. Tambahkan kolom store_id pada setiap tabel tenant jika belum ada
        foreach ($tenantTables as $tableName) {
            if (Schema::hasTable($tableName)) {
                if (!Schema::hasColumn($tableName, 'store_id')) {
                    Schema::table($tableName, function (Blueprint $table) {
                        $table->unsignedBigInteger('store_id')->nullable()->after('id')->index();
                    });
                }
            }
        }

        // 4. Inisialisasi Toko Default #1 (Toko Utama / Demo) agar data lama aman 100%
        $existingStoreName = DB::table('settings')->where('key', 'store_name')->value('value') ?: 'Toko Utama';
        $existingStoreAddress = DB::table('settings')->where('key', 'store_address')->value('value') ?: 'Jl. Utama No. 1';
        $existingBankName = DB::table('settings')->where('key', 'payout_bank_name')->value('value') ?: 'BCA';
        $existingAccNum = DB::table('settings')->where('key', 'payout_account_number')->value('value') ?: '';
        $existingAccHolder = DB::table('settings')->where('key', 'payout_account_holder')->value('value') ?: '';

        $defaultStore = DB::table('stores')->where('id', 1)->first();
        if (!$defaultStore) {
            DB::table('stores')->insert([
                'id' => 1,
                'name' => $existingStoreName,
                'slug' => Str::slug($existingStoreName) ?: 'toko-utama',
                'address' => $existingStoreAddress,
                'phone' => '08123456789',
                'payout_bank_name' => $existingBankName,
                'payout_account_number' => $existingAccNum,
                'payout_account_holder' => $existingAccHolder,
                'tax_rate_percent' => 11.00,
                'status' => 'active',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        // 5. Hubungkan seluruh data lama yang sudah ada ke store_id = 1
        foreach ($tenantTables as $tableName) {
            if (Schema::hasTable($tableName) && Schema::hasColumn($tableName, 'store_id')) {
                DB::table($tableName)->whereNull('store_id')->update(['store_id' => 1]);
            }
        }

        // 6. Khusus Developer: set store_id = null (Akses Global Seluruh Toko)
        $developerRole = DB::table('roles')->where('name', 'Developer')->first();
        if ($developerRole) {
            $developerUserIds = DB::table('model_has_roles')
                ->where('role_id', $developerRole->id)
                ->where('model_type', 'App\Models\User')
                ->pluck('model_id');

            if ($developerUserIds->isNotEmpty()) {
                DB::table('users')->whereIn('id', $developerUserIds)->update(['store_id' => null]);
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $tenantTables = [
            'settings',
            'stock_movements',
            'stock_adjustments',
            'sale_return_details',
            'sale_returns',
            'sale_details',
            'sales',
            'cashier_sessions',
            'capital_deposits',
            'journal_entries',
            'accounts',
            'payment_methods',
            'expenses',
            'expense_categories',
            'vouchers',
            'purchase_order_details',
            'purchase_orders',
            'productions',
            'production_materials',
            'product_plannings',
            'suppliers',
            'materials',
            'categories',
            'products',
            'users',
        ];

        foreach ($tenantTables as $tableName) {
            if (Schema::hasTable($tableName) && Schema::hasColumn($tableName, 'store_id')) {
                Schema::table($tableName, function (Blueprint $table) {
                    $table->dropColumn('store_id');
                });
            }
        }

        Schema::dropIfExists('stores');
    }
};
