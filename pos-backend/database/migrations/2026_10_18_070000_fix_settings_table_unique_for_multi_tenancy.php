<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Schema::hasTable('settings')) {
            // 1. Drop index unique lama pada kolom 'key' saja
            try {
                DB::statement('ALTER TABLE settings DROP INDEX settings_key_unique');
            } catch (\Exception $e) {}

            // 2. Buat composite unique key baru (store_id, key)
            try {
                DB::statement('ALTER TABLE settings ADD UNIQUE KEY settings_store_id_key_unique (store_id, `key`)');
            } catch (\Exception $e) {}
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('settings')) {
            try {
                DB::statement('ALTER TABLE settings DROP INDEX settings_store_id_key_unique');
            } catch (\Exception $e) {}

            try {
                DB::statement('ALTER TABLE settings ADD UNIQUE KEY settings_key_unique (`key`)');
            } catch (\Exception $e) {}
        }
    }
};
