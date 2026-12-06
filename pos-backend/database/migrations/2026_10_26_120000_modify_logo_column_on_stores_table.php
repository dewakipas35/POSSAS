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
        Schema::table('stores', function (Blueprint $table) {
            $table->longText('logo')->nullable()->change();
            $table->text('address')->nullable()->change();
            $table->text('receipt_footer')->nullable()->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->text('logo')->nullable()->change();
            $table->string('address', 255)->nullable()->change();
            $table->string('receipt_footer', 255)->nullable()->change();
        });
    }
};
