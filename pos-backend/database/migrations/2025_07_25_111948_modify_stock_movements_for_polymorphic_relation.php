<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('stock_movements', function (Blueprint $table) {
            // Hapus foreign key dan kolom lama
            $table->dropForeign(['product_id']);
            $table->dropColumn('product_id');

            // Tambahkan kolom baru untuk relasi polimorfik
            $table->morphs('stockable'); // Ini akan membuat kolom stockable_id dan stockable_type
        });
    }

    public function down(): void
    {
        Schema::table('stock_movements', function (Blueprint $table) {
            $table->dropMorphs('stockable');
            $table->foreignId('product_id')->constrained('products');
        });
    }
};
