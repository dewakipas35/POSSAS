<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_planning_details', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_planning_id')->constrained('product_plannings')->onDelete('cascade');
            $table->morphs('purchasable');
            $table->integer('quantity');
            $table->decimal('price_per_unit', 15, 2);
            $table->decimal('subtotal', 15, 2);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_planning_details');
    }
};
