<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('capital_deposits', 'type')) {
            Schema::table('capital_deposits', function (Blueprint $table) {
                $table->string('type', 20)->default('capital')->after('amount');
            });

            DB::table('capital_deposits')
                ->where('description', 'like', '%Pindah%')
                ->orWhere('description', 'like', '%Setor Kas Laci ke%')
                ->orWhere('description', 'like', '%Tarik Dana dari%')
                ->update(['type' => 'mutasi']);
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('capital_deposits', 'type')) {
            Schema::table('capital_deposits', function (Blueprint $table) {
                $table->dropColumn('type');
            });
        }
    }
};
