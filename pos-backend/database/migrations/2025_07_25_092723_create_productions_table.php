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
        Schema::create('productions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained('products'); // Produk jadi yang dihasilkan
            $table->unsignedInteger('quantity_target'); // Target kuantitas produksi
            $table->decimal('total_cost', 15, 2)->default(0); // Total biaya dari bahan baku
            $table->enum('status', ['draft', 'completed'])->default('draft');
            $table->timestamps();
        });
    }
    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('productions');
    }
};
