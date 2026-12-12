<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Definisi composite unique per tenant (store_id, <kolom>) untuk menggantikan
     * constraint unique global yang tersisa di MySQL maupun SQLite.
     *
     * @var array<string, array{column: string, composite_index: string}>
     */
    private array $targets = [
        'accounts' => [
            'column' => 'code',
            'composite_index' => 'accounts_store_id_code_unique',
        ],
        'materials' => [
            'column' => 'name',
            'composite_index' => 'materials_store_id_name_unique',
        ],
        'payment_methods' => [
            'column' => 'name',
            'composite_index' => 'payment_methods_store_id_name_unique',
        ],
    ];

    public function up(): void
    {
        foreach ($this->targets as $tableName => $config) {
            $column = $config['column'];
            $compositeIndexName = $config['composite_index'];

            if (
                !Schema::hasTable($tableName)
                || !Schema::hasColumn($tableName, 'store_id')
                || !Schema::hasColumn($tableName, $column)
            ) {
                continue;
            }

            $indexes = Schema::getIndexes($tableName);
            $globalUniqueNames = [];
            $hasCompositeUnique = false;

            foreach ($indexes as $index) {
                if (empty($index['unique']) || !empty($index['primary'])) {
                    continue;
                }

                $cols = array_values($index['columns'] ?? []);
                if ($cols === [$column]) {
                    $globalUniqueNames[] = $index['name'];
                } elseif ($cols === ['store_id', $column]) {
                    $hasCompositeUnique = true;
                }
            }

            if (!empty($globalUniqueNames)) {
                Schema::table($tableName, function (Blueprint $table) use ($globalUniqueNames) {
                    foreach ($globalUniqueNames as $indexName) {
                        $table->dropUnique($indexName);
                    }
                });
            }

            if (!$hasCompositeUnique) {
                Schema::table($tableName, function (Blueprint $table) use ($column, $compositeIndexName) {
                    $table->unique(['store_id', $column], $compositeIndexName);
                });
            }
        }
    }

    public function down(): void
    {
        foreach ($this->targets as $tableName => $config) {
            $compositeIndexName = $config['composite_index'];

            if (!Schema::hasTable($tableName)) {
                continue;
            }

            $indexes = Schema::getIndexes($tableName);
            $hasNamedComposite = false;

            foreach ($indexes as $index) {
                if (($index['name'] ?? null) === $compositeIndexName && !empty($index['unique'])) {
                    $hasNamedComposite = true;
                    break;
                }
            }

            if ($hasNamedComposite) {
                Schema::table($tableName, function (Blueprint $table) use ($compositeIndexName) {
                    $table->dropUnique($compositeIndexName);
                });
            }
        }
    }
};
