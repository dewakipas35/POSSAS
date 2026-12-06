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
        // 1. expense_categories: drop unique on name
        try {
            DB::statement('ALTER TABLE expense_categories DROP INDEX expense_categories_name_unique');
        } catch (\Exception $e) {}

        // 2. categories: drop unique on slug / name
        try {
            DB::statement('ALTER TABLE categories DROP INDEX categories_slug_unique');
        } catch (\Exception $e) {}
        try {
            DB::statement('ALTER TABLE categories DROP INDEX categories_name_unique');
        } catch (\Exception $e) {}

        // 3. materials: drop unique on name if exists
        try {
            DB::statement('ALTER TABLE materials DROP INDEX materials_name_unique');
        } catch (\Exception $e) {}

        // 4. payment_methods: drop unique on name
        try {
            DB::statement('ALTER TABLE payment_methods DROP INDEX payment_methods_name_unique');
        } catch (\Exception $e) {}
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
    }
};
