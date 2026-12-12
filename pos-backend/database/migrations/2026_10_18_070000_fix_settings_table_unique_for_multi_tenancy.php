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
        if (!Schema::hasTable('settings') || !Schema::hasColumn('settings', 'store_id')) {
            return;
        }

        $indexes = Schema::getIndexes('settings');
        $globalKeyUniqueNames = [];
        $hasCompositeUnique = false;

        foreach ($indexes as $index) {
            if (empty($index['unique']) || !empty($index['primary'])) {
                continue;
            }
            $cols = array_values($index['columns'] ?? []);
            if ($cols === ['key']) {
                $globalKeyUniqueNames[] = $index['name'];
            } elseif ($cols === ['store_id', 'key']) {
                $hasCompositeUnique = true;
            }
        }

        if (!empty($globalKeyUniqueNames)) {
            Schema::table('settings', function (Blueprint $table) use ($globalKeyUniqueNames) {
                foreach ($globalKeyUniqueNames as $indexName) {
                    $table->dropUnique($indexName);
                }
            });
        }

        if (!$hasCompositeUnique) {
            Schema::table('settings', function (Blueprint $table) {
                $table->unique(['store_id', 'key'], 'settings_store_id_key_unique');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (!Schema::hasTable('settings')) {
            return;
        }

        $indexes = Schema::getIndexes('settings');
        $hasComposite = false;
        foreach ($indexes as $index) {
            if (($index['name'] ?? null) === 'settings_store_id_key_unique' && !empty($index['unique'])) {
                $hasComposite = true;
                break;
            }
        }

        if ($hasComposite) {
            Schema::table('settings', function (Blueprint $table) {
                $table->dropUnique('settings_store_id_key_unique');
            });
        }
    }
};
