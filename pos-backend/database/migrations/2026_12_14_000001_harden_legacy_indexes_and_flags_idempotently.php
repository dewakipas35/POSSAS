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
        $this->hardenLiquidCashAccountFlags();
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

        $methods = DB::table('payment_methods')->get(['id', 'name', 'type', 'is_gateway', 'is_system', 'system_code']);
        foreach ($methods as $method) {
            $nameLower = strtolower(trim((string) ($method->name ?? '')));
            $typeLower = strtolower(trim((string) ($method->type ?? '')));

            $isStaticOrManualQris = str_contains($nameLower, 'statis')
                || str_contains($nameLower, 'static')
                || str_contains($nameLower, 'manual')
                || str_contains($nameLower, 'offline');

            // 1. Metode kas kustom (mis. "Kas Kecil") dengan type='cash' bukan system method (hanya Tunai/Cash)
            if (
                $typeLower === 'cash'
                && !in_array($nameLower, ['tunai', 'cash'], true)
                && ($method->system_code === 'cash' || (bool) $method->is_system || (bool) $method->is_gateway)
            ) {
                DB::table('payment_methods')
                    ->where('id', $method->id)
                    ->update([
                        'is_gateway' => false,
                        'is_system' => false,
                        'system_code' => null,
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
                    ->update([
                        'is_gateway' => false,
                        'is_system' => false,
                        'system_code' => null,
                    ]);
            }
        }
    }

    private function hardenLiquidCashAccountFlags(): void
    {
        if (!Schema::hasTable('accounts') || !Schema::hasColumn('accounts', 'is_cash_account')) {
            return;
        }

        // Backfill idempoten akun Aset 11xx / akun kas/bank/e-wallet likuid tanpa account_number -> true
        // (tetap mengecualikan 1103 & akun non-kas seperti Persediaan/Stok/Piutang/Aset Tetap/Peralatan)
        DB::table('accounts')
            ->whereIn('type', ['Aset', 'asset'])
            ->where('code', '!=', '1103')
            ->where('is_cash_account', false)
            ->where(function ($q) {
                $q->where('code', 'like', '11%')
                    ->orWhere('name', 'like', '%Kas%')
                    ->orWhere('name', 'like', '%Cash%')
                    ->orWhere('name', 'like', '%Bank%')
                    ->orWhere('name', 'like', '%BCA%')
                    ->orWhere('name', 'like', '%BRI%')
                    ->orWhere('name', 'like', '%BNI%')
                    ->orWhere('name', 'like', '%Mandiri%')
                    ->orWhere('name', 'like', '%QRIS%')
                    ->orWhere('name', 'like', '%GoPay%')
                    ->orWhere('name', 'like', '%OVO%')
                    ->orWhere('name', 'like', '%DANA%')
                    ->orWhere('name', 'like', '%ShopeePay%')
                    ->orWhere('name', 'like', '%Wallet%')
                    ->orWhere('name', 'like', '%Rekening%');
            })
            ->where(function ($q) {
                $q->where('name', 'not like', '%Persediaan%')
                    ->where('name', 'not like', '%Stok%')
                    ->where('name', 'not like', '%Inventory%')
                    ->where('name', 'not like', '%Piutang%')
                    ->where('name', 'not like', '%Peralatan%')
                    ->where('name', 'not like', '%Kendaraan%')
                    ->where('name', 'not like', '%Bangunan%')
                    ->where('name', 'not like', '%Inventaris%')
                    ->where('name', 'not like', '%Aset Tetap%')
                    ->where('name', 'not like', '%Tanah%')
                    ->where('name', 'not like', '%Mesin%')
                    ->where('name', 'not like', '%Akumulasi%');
            })
            ->update(['is_cash_account' => true]);

        DB::table('accounts')
            ->where('code', '1103')
            ->update(['is_cash_account' => false]);
    }

    public function down(): void
    {
        // Idempotent data & index hardening bersifat non-destruktif; tidak ada rollback yang diperlukan.
    }
};
