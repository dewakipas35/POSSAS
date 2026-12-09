<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('accounts') && !Schema::hasColumn('accounts', 'account_number')) {
            Schema::table('accounts', function (Blueprint $table) {
                $table->string('account_number', 50)->nullable()->after('type');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('accounts') && Schema::hasColumn('accounts', 'account_number')) {
            Schema::table('accounts', function (Blueprint $table) {
                $table->dropColumn('account_number');
            });
        }
    }
};
