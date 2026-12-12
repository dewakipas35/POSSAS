<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('payment_methods')) {
            $addedFlagColumn = !Schema::hasColumn('payment_methods', 'is_gateway')
                || !Schema::hasColumn('payment_methods', 'is_system')
                || !Schema::hasColumn('payment_methods', 'system_code');

            Schema::table('payment_methods', function (Blueprint $table) {
                if (!Schema::hasColumn('payment_methods', 'is_gateway')) {
                    $table->boolean('is_gateway')->default(false)->after('type');
                }
                if (!Schema::hasColumn('payment_methods', 'is_system')) {
                    $table->boolean('is_system')->default(false)->after('is_gateway');
                }
                if (!Schema::hasColumn('payment_methods', 'system_code')) {
                    $table->string('system_code', 50)->nullable()->after('is_system');
                }
            });

            // Backfill HANYA ketika kolom flag baru ditambahkan agar re-run migrasi tidak menimpa pilihan manual Superadmin.
            if ($addedFlagColumn) {
                $methods = DB::table('payment_methods')->get(['id', 'name', 'type', 'is_gateway', 'is_system', 'system_code']);
                foreach ($methods as $method) {
                    $nameLower = strtolower(trim((string) ($method->name ?? '')));
                    $typeLower = strtolower(trim((string) ($method->type ?? '')));

                    $isGateway = (bool) $method->is_gateway;
                    $isSystem = (bool) $method->is_system;
                    $systemCode = $method->system_code;

                    $isStaticOrManualQris = str_contains($nameLower, 'statis')
                        || str_contains($nameLower, 'static')
                        || str_contains($nameLower, 'manual')
                        || str_contains($nameLower, 'offline');

                    if (in_array($nameLower, ['tunai', 'cash'], true)) {
                        $isGateway = false;
                        $isSystem = true;
                        $systemCode = $systemCode ?: 'cash';
                    } elseif ($typeLower === 'cash') {
                        // Metode kas kustom (mis. "Kas Kecil") tetap bukan gateway dan tidak dikunci sebagai system method
                        $isGateway = false;
                    } elseif (!$isStaticOrManualQris && (str_contains($nameLower, 'qris') || str_contains($nameLower, 'midtrans'))) {
                        $isGateway = true;
                        $isSystem = true;
                        $systemCode = $systemCode ?: 'qris_midtrans';
                    }

                    DB::table('payment_methods')
                        ->where('id', $method->id)
                        ->update([
                            'is_gateway' => $isGateway,
                            'is_system' => $isSystem,
                            'system_code' => $systemCode,
                        ]);
                }
            }
        }

        if (Schema::hasTable('payout_requests')) {
            Schema::table('payout_requests', function (Blueprint $table) {
                if (!Schema::hasColumn('payout_requests', 'payout_type')) {
                    $table->string('payout_type', 30)->default('platform_developer')->after('status');
                }
                if (!Schema::hasColumn('payout_requests', 'idempotency_key')) {
                    $table->string('idempotency_key', 100)->nullable()->unique()->after('payout_type');
                }
                if (Schema::hasColumn('payout_requests', 'status')) {
                    $table->string('status', 40)->default('pending')->change();
                }
            });

            // Backfill payout lama: Pencairan Mandiri -> 'store_custom', lainnya -> 'platform_developer'
            DB::table('payout_requests')
                ->where('reference_note', 'like', '%Pencairan Mandiri%')
                ->update(['payout_type' => 'store_custom']);

            DB::table('payout_requests')
                ->whereNull('payout_type')
                ->update(['payout_type' => 'platform_developer']);
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('payout_requests')) {
            Schema::table('payout_requests', function (Blueprint $table) {
                if (Schema::hasColumn('payout_requests', 'idempotency_key')) {
                    $table->dropUnique(['idempotency_key']);
                    $table->dropColumn('idempotency_key');
                }
                if (Schema::hasColumn('payout_requests', 'payout_type')) {
                    $table->dropColumn('payout_type');
                }
            });
        }

        if (Schema::hasTable('payment_methods')) {
            Schema::table('payment_methods', function (Blueprint $table) {
                $cols = array_values(array_filter(
                    ['system_code', 'is_system', 'is_gateway'],
                    fn ($col) => Schema::hasColumn('payment_methods', $col)
                ));
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};
