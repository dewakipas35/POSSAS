<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. Update Accounts table: unique (store_id, code)
        try {
            DB::statement('ALTER TABLE accounts DROP INDEX accounts_code_unique');
        } catch (\Exception $e) {}

        try {
            DB::statement('ALTER TABLE accounts ADD UNIQUE KEY accounts_store_id_code_unique (store_id, code)');
        } catch (\Exception $e) {}

        // 2. Update Payment Methods table: unique (store_id, name)
        try {
            DB::statement('ALTER TABLE payment_methods DROP INDEX payment_methods_name_unique');
        } catch (\Exception $e) {}

        // 3. Update Vouchers table: unique (store_id, code)
        try {
            DB::statement('ALTER TABLE vouchers DROP INDEX vouchers_code_unique');
        } catch (\Exception $e) {}
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        try {
            DB::statement('ALTER TABLE accounts DROP INDEX accounts_store_id_code_unique');
            DB::statement('ALTER TABLE accounts ADD UNIQUE KEY accounts_code_unique (code)');
        } catch (\Exception $e) {}
    }
};
