<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Definisi composite unique per tenant (store_id, <kolom>) untuk hardened idempotency
     * di SQLite maupun MySQL, termasuk deduplikasi defensif sebelum pembuatan index.
     *
     * @var array<string, array{column: string, composite_index: string}>
     */
    private array $compositeUniqueTargets = [
        'settings' => [
            'column' => 'key',
            'composite_index' => 'settings_store_id_key_unique',
        ],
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
        $this->dropStaleGlobalUniqueIndexes();
        $this->hardenCompositeUniqueIndexes();
        $this->hardenPaymentMethodFlags();
        $this->logUnflaggedAsset11xxAccounts();
    }

    /**
     * Pastikan global unique index lama dari migrasi 2026_08_30_022000 (yang memakai sintaks ALTER TABLE MySQL-only)
     * juga bersih secara lintas-DB (termasuk SQLite) agar multi-tenant initializeStore tidak gagal.
     */
    private function dropStaleGlobalUniqueIndexes(): void
    {
        $legacyDrops = [
            'expense_categories' => ['name'],
            'categories' => ['slug', 'name'],
        ];

        foreach ($legacyDrops as $tableName => $columns) {
            if (!Schema::hasTable($tableName)) {
                continue;
            }

            $indexes = Schema::getIndexes($tableName);
            $toDrop = [];

            foreach ($indexes as $index) {
                if (empty($index['unique']) || !empty($index['primary'])) {
                    continue;
                }
                $cols = array_values($index['columns'] ?? []);
                if (count($cols) === 1 && in_array($cols[0], $columns, true)) {
                    $toDrop[] = $index['name'];
                }
            }

            if (!empty($toDrop)) {
                Schema::table($tableName, function (Blueprint $table) use ($toDrop) {
                    foreach ($toDrop as $indexName) {
                        $table->dropUnique($indexName);
                    }
                });
            }
        }
    }

    private function hardenCompositeUniqueIndexes(): void
    {
        foreach ($this->compositeUniqueTargets as $tableName => $config) {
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

    private function hardenPaymentMethodFlags(): void
    {
        if (
            !Schema::hasTable('payment_methods')
            || !Schema::hasColumn('payment_methods', 'is_gateway')
            || !Schema::hasColumn('payment_methods', 'is_system')
            || !Schema::hasColumn('payment_methods', 'system_code')
        ) {
            return;
        }

        $methods = DB::table('payment_methods')->get(['id', 'store_id', 'name', 'type', 'is_gateway', 'is_system', 'system_code']);
        foreach ($methods as $method) {
            $nameLower = strtolower(trim((string) ($method->name ?? '')));
            $typeLower = strtolower(trim((string) ($method->type ?? '')));

            $isStaticOrManualQris = str_contains($nameLower, 'statis')
                || str_contains($nameLower, 'static')
                || str_contains($nameLower, 'manual')
                || str_contains($nameLower, 'offline');

            $before = [
                'is_gateway' => (bool) $method->is_gateway,
                'is_system' => (bool) $method->is_system,
                'system_code' => $method->system_code,
            ];
            $after = [
                'is_gateway' => false,
                'is_system' => false,
                'system_code' => null,
            ];

            // 1. Metode kas kustom (mis. "Kas Kecil") dengan type='cash' bukan system method (hanya Tunai/Cash)
            if (
                $typeLower === 'cash'
                && !in_array($nameLower, ['tunai', 'cash'], true)
                && ($method->system_code === 'cash' || (bool) $method->is_system || (bool) $method->is_gateway)
            ) {
                DB::table('payment_methods')
                    ->where('id', $method->id)
                    ->update($after);

                Log::warning('Migrasi hardening payment_methods: flag metode kas kustom dinormalisasi.', [
                    'id' => $method->id,
                    'store_id' => $method->store_id,
                    'name' => $method->name,
                    'before' => $before,
                    'after' => $after,
                ]);
                continue;
            }

            // 2. Metode QRIS statis/manual/offline tidak boleh dianggap gateway Midtrans atau dikunci sebagai system method
            if (
                $isStaticOrManualQris
                && ((bool) $method->is_gateway || $method->system_code === 'qris_midtrans')
            ) {
                DB::table('payment_methods')
                    ->where('id', $method->id)
                    ->update($after);

                Log::warning('Migrasi hardening payment_methods: flag metode QRIS statis/manual/offline dinormalisasi.', [
                    'id' => $method->id,
                    'store_id' => $method->store_id,
                    'name' => $method->name,
                    'before' => $before,
                    'after' => $after,
                ]);
            }
        }
    }

    /**
     * Aturan akhir is_cash_account HANYA diatur oleh 2026_12_12_000004:
     * 1101 & 1102 = true; akun Aset (bukan 1103) dengan account_number terisi = true; 1103 = false; sisanya false.
     * Migrasi ini TIDAK mengubah is_cash_account secara otomatis, melainkan mencatat daftar akun Aset 11xx
     * yang masih is_cash_account=false lewat Log::warning agar tetap tercatat di produksi (LOG_LEVEL=warning)
     * dan dapat ditinjau Superadmin.
     */
    private function logUnflaggedAsset11xxAccounts(): void
    {
        if (!Schema::hasTable('accounts') || !Schema::hasColumn('accounts', 'is_cash_account')) {
            return;
        }

        $unflagged = DB::table('accounts')
            ->whereIn('type', ['Aset', 'asset'])
            ->where('code', 'like', '11%')
            ->whereNotIn('code', ['1101', '1102', '1103'])
            ->where('is_cash_account', false)
            ->orderBy('store_id')
            ->orderBy('code')
            ->get(['id', 'store_id', 'code', 'name']);

        if ($unflagged->isNotEmpty()) {
            Log::warning('Migrasi hardening: akun Aset 11xx dengan is_cash_account=false berikut perlu ditinjau Superadmin (tidak diubah otomatis).', [
                'count' => $unflagged->count(),
                'accounts' => $unflagged->map(fn ($row) => [
                    'id' => $row->id,
                    'store_id' => $row->store_id,
                    'code' => $row->code,
                    'name' => $row->name,
                ])->all(),
            ]);
        }
    }

    public function down(): void
    {
        // Idempotent data & index hardening bersifat non-destruktif; tidak ada rollback yang diperlukan.
    }
};
