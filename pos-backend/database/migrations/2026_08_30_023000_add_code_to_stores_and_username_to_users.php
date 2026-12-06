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
        // 1. Tambah kolom code ke tabel stores
        if (Schema::hasTable('stores') && !Schema::hasColumn('stores', 'code')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->string('code', 30)->nullable()->after('name')->index();
            });

            // Isi kode toko otomatis untuk toko yang sudah ada
            $existingStores = DB::table('stores')->get();
            foreach ($existingStores as $index => $store) {
                $prefix = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', $store->name), 0, 5)) ?: 'STORE';
                $code = $prefix . str_pad($store->id, 2, '0', STR_PAD_LEFT);
                DB::table('stores')->where('id', $store->id)->update(['code' => $code]);
            }

            try {
                DB::statement('ALTER TABLE stores ADD UNIQUE KEY stores_code_unique (code)');
            } catch (\Exception $e) {}
        }

        // 2. Tambah kolom username ke tabel users
        if (Schema::hasTable('users') && !Schema::hasColumn('users', 'username')) {
            Schema::table('users', function (Blueprint $table) {
                $table->string('username', 50)->nullable()->after('name');
            });

            // Isi default username untuk user lama
            $existingUsers = DB::table('users')->get();
            foreach ($existingUsers as $u) {
                $username = explode('@', $u->email)[0];
                DB::table('users')->where('id', $u->id)->update(['username' => $username]);
            }
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('users') && Schema::hasColumn('users', 'username')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropColumn('username');
            });
        }

        if (Schema::hasTable('stores') && Schema::hasColumn('stores', 'code')) {
            Schema::table('stores', function (Blueprint $table) {
                $table->dropColumn('code');
            });
        }
    }
};
