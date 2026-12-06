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
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->text('description')->nullable();
            $table->decimal('price', 15, 2)->default(0);
            $table->integer('stock')->default(0);

            // Asumsi kita akan punya tabel 'categories' nanti
            // onDelete('set null') berarti jika kategori dihapus, field ini akan menjadi NULL
            $table->foreignId('category_id')->nullable()->constrained('categories')->onDelete('set null');

            $table->timestamps();
            $table->softDeletes(); // Ini untuk fitur Soft Delete (kolom `deleted_at`)
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
