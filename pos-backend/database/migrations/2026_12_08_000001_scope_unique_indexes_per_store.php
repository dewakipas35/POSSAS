<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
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
                // Deduplikasi defensif sebelum membuat composite unique index agar migrasi di DB produksi lama
                // tidak gagal dengan MySQL 1062 Duplicate entry apabila ada baris duplikat historis pada store yang sama.
                $duplicateGroups = DB::table($tableName)
                    ->select('store_id', $column)
                    ->whereNotNull($column)
                    ->groupBy('store_id', $column)
                    ->havingRaw('COUNT(*) > 1')
                    ->get();

                foreach ($duplicateGroups as $group) {
                    $rows = DB::table($tableName)
                        ->where(function ($q) use ($group) {
                            if ($group->store_id === null) {
                                $q->whereNull('store_id');
                            } else {
                                $q->where('store_id', $group->store_id);
                            }
                        })
                        ->where($column, $group->{$column})
                        ->orderBy('id')
                        ->get(['id', $column]);

                    // Pertahankan baris tertua (id terkecil), beri suffix pada baris duplikat yang lebih baru
                    foreach ($rows->slice(1) as $dupRow) {
                        $newVal = mb_substr((string) $dupRow->{$column}, 0, 220) . '-dup-' . $dupRow->id;
                        DB::table($tableName)
                            ->where('id', $dupRow->id)
                            ->update([$column => $newVal]);

                        Log::warning("Migrasi composite unique {$tableName}.({$column}): nilai duplikat di-rename otomatis.", [
                            'table' => $tableName,
                            'store_id' => $group->store_id,
                            'row_id' => $dupRow->id,
                            'old_value' => $dupRow->{$column},
                            'new_value' => $newVal,
                        ]);
                    }
                }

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
