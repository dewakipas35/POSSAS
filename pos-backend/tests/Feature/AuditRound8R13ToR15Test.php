<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\SaleReturn;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound8R13ToR15Test extends TestCase
{
    use RefreshDatabase;

    private function createInitializedStore(string $slug): Store
    {
        $store = Store::create([
            'name' => 'Toko ' . strtoupper($slug),
            'slug' => $slug,
            'code' => strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $slug), 0, 8)),
            'status' => 'active',
        ]);

        app(StoreInitializerService::class)->initializeStore($store);

        return $store;
    }

    public function test_r13_migrations_keep_non_cash_11xx_accounts_false_and_log_for_review(): void
    {
        $store = $this->createInitializedStore('r13-cash-flags');

        // Seed 4 akun Aset 11xx NON-kas (tanpa account_number) + 1 akun Aset ber-account_number
        $nonCashDefinitions = [
            ['code' => '1104', 'name' => 'Kasbon Karyawan'],
            ['code' => '1105', 'name' => 'Uang Muka Pembelian'],
            ['code' => '1106', 'name' => 'Perlengkapan'],
            ['code' => '1107', 'name' => 'Biaya Dibayar Dimuka'],
        ];

        $nonCashIds = [];
        foreach ($nonCashDefinitions as $def) {
            $nonCashIds[$def['code']] = DB::table('accounts')->insertGetId([
                'store_id' => $store->id,
                'code' => $def['code'],
                'name' => $def['name'],
                'type' => 'Aset',
                'account_number' => null,
                'is_cash_account' => false,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        $withAccountNumberId = DB::table('accounts')->insertGetId([
            'store_id' => $store->id,
            'code' => '1108',
            'name' => 'Bank Mandiri Operasional',
            'type' => 'Aset',
            'account_number' => '1370009988776',
            'is_cash_account' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Simulasikan eksekusi berurutan seluruh migrasi is_cash_account -> hardening (2026_12_12_000004 lalu 2026_12_14_000001)
        $addCashFlagMigration = require database_path('migrations/2026_12_12_000004_add_is_cash_account_to_accounts_table.php');
        $hardeningMigration = require database_path('migrations/2026_12_14_000001_harden_legacy_indexes_and_flags_idempotently.php');

        // Kembalikan tabel ke kondisi sebelum kolom is_cash_account ditambahkan, lalu jalankan kedua migrasi berurutan
        $addCashFlagMigration->down();
        $addCashFlagMigration->up();

        // Pasang spy khusus untuk memverifikasi Log::info dari migrasi 2026_12_14_000001
        Log::spy();

        $hardeningMigration->up();

        // Aturan akhir is_cash_account:
        // - 1101 & 1102 = true
        // - akun Aset dengan account_number terisi = true
        // - 1103 = false
        // - 4 akun 11xx tanpa account_number ("Kasbon Karyawan", "Uang Muka Pembelian", "Perlengkapan", "Biaya Dibayar Dimuka") TETAP false
        $this->assertTrue((bool) DB::table('accounts')->where('store_id', $store->id)->where('code', '1101')->value('is_cash_account'));
        $this->assertTrue((bool) DB::table('accounts')->where('store_id', $store->id)->where('code', '1102')->value('is_cash_account'));
        $this->assertTrue((bool) DB::table('accounts')->where('id', $withAccountNumberId)->value('is_cash_account'));
        $this->assertFalse((bool) DB::table('accounts')->where('store_id', $store->id)->where('code', '1103')->value('is_cash_account'));

        foreach ($nonCashIds as $code => $id) {
            $this->assertFalse(
                (bool) DB::table('accounts')->where('id', $id)->value('is_cash_account'),
                "Akun {$code} tanpa account_number harus TETAP is_cash_account=false setelah semua migrasi dijalankan."
            );
        }

        // Pastikan migrasi 2026_12_14_000001 mencatat daftar akun 11xx yang is_cash_account=false lewat Log::warning (R17)
        Log::shouldHaveReceived('warning')->withArgs(function (string $message, array $context = []) use ($store, $nonCashIds) {
            if (!isset($context['accounts']) || !is_array($context['accounts'])) {
                return false;
            }
            $loggedByCode = [];
            foreach ($context['accounts'] as $item) {
                $row = (array) $item;
                if (isset($row['code'])) {
                    $loggedByCode[$row['code']] = $row;
                }
            }

            foreach (['1104' => 'Kasbon Karyawan', '1105' => 'Uang Muka Pembelian', '1106' => 'Perlengkapan', '1107' => 'Biaya Dibayar Dimuka'] as $code => $name) {
                if (!isset($loggedByCode[$code])) {
                    return false;
                }
                $entry = $loggedByCode[$code];
                if (
                    (int) ($entry['id'] ?? 0) !== (int) $nonCashIds[$code]
                    || (int) ($entry['store_id'] ?? 0) !== (int) $store->id
                    || ($entry['name'] ?? null) !== $name
                ) {
                    return false;
                }
            }

            return true;
        })->once();
    }

    public function test_r14_harden_payment_method_flags_logs_warning_with_before_and_after_for_each_updated_row(): void
    {
        $store = $this->createInitializedStore('r14-pm-warnings');

        $customCashId = DB::table('payment_methods')->insertGetId([
            'store_id' => $store->id,
            'name' => 'Kas Kecil',
            'type' => 'cash',
            'is_gateway' => false,
            'is_system' => true,
            'system_code' => 'cash',
            'is_active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $staticQrisId = DB::table('payment_methods')->insertGetId([
            'store_id' => $store->id,
            'name' => 'QRIS Statis Meja',
            'type' => 'non-cash',
            'is_gateway' => true,
            'is_system' => true,
            'system_code' => 'qris_midtrans',
            'is_active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('payment_methods')->insert([
            'store_id' => $store->id,
            'name' => 'Transfer BCA Manual',
            'type' => 'non-cash',
            'is_gateway' => false,
            'is_system' => false,
            'system_code' => null,
            'is_active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Log::spy();

        $hardeningMigration = require database_path('migrations/2026_12_14_000001_harden_legacy_indexes_and_flags_idempotently.php');
        $hardeningMigration->up();

        // Setiap baris payment_methods yang diubah harus dicatat lewat Log::warning dengan id, store_id, name, before, after
        Log::shouldHaveReceived('warning')->withArgs(function (string $message, array $context = []) use ($customCashId, $store) {
            return (int) ($context['id'] ?? 0) === (int) $customCashId
                && (int) ($context['store_id'] ?? 0) === (int) $store->id
                && ($context['name'] ?? null) === 'Kas Kecil'
                && ($context['before'] ?? null) === [
                    'is_gateway' => false,
                    'is_system' => true,
                    'system_code' => 'cash',
                ]
                && ($context['after'] ?? null) === [
                    'is_gateway' => false,
                    'is_system' => false,
                    'system_code' => null,
                ];
        })->once();

        Log::shouldHaveReceived('warning')->withArgs(function (string $message, array $context = []) use ($staticQrisId, $store) {
            return (int) ($context['id'] ?? 0) === (int) $staticQrisId
                && (int) ($context['store_id'] ?? 0) === (int) $store->id
                && ($context['name'] ?? null) === 'QRIS Statis Meja'
                && ($context['before'] ?? null) === [
                    'is_gateway' => true,
                    'is_system' => true,
                    'system_code' => 'qris_midtrans',
                ]
                && ($context['after'] ?? null) === [
                    'is_gateway' => false,
                    'is_system' => false,
                    'system_code' => null,
                ];
        })->once();

        // Jalankan ulang (idempoten): tidak boleh ada warning tambahan karena tidak ada baris yang berubah lagi (total tetap 2)
        $hardeningMigration->up();
        Log::shouldHaveReceived('warning')->twice();
    }

    public function test_r15_sales_report_and_sale_detail_expose_reconciliation_origin_and_amounts(): void
    {
        $store = $this->createInitializedStore('r15-recon-meta');

        $role = Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        $superadmin = User::factory()->create([
            'store_id' => $store->id,
            'email' => 'superadmin-r15@example.com',
        ]);
        $superadmin->assignRole($role);

        $category = Category::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'name' => 'Minuman R15',
        ]);
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'category_id' => $category->id,
            'name' => 'Kopi R15',
            'price' => 50000,
            'cost' => 20000,
            'stock' => 10,
        ]);
        $qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1102')->firstOrFail();
        $revAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '4101')->firstOrFail();

        // 1) Sale BOOKED (sudah punya jurnal penjualan asli + refund parsial 30k terjurnal + retur manual 50k + total refund gateway 60k)
        //    -> origin = 'booked'
        //    -> unbooked_gateway_refund = 60000 - 30000 = 30000
        //    -> remaining_reversible = 100000 - 50000 - 30000 = 20000
        $bookedSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'needs_reconciliation',
            'midtrans_order_id' => 'POS-R15-BOOKED-1',
            'gateway_refunded_amount' => 60000,
            'gateway_refund_journaled_amount' => 30000,
        ]);
        SaleDetail::create([
            'sale_id' => $bookedSale->id,
            'product_id' => $product->id,
            'quantity' => 2,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 100000,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $bankAccount->id,
            'date' => now()->toDateString(),
            'description' => 'Penjualan QRIS #' . $bookedSale->id,
            'debit' => 100000,
            'credit' => 0,
            'journalable_type' => Sale::class,
            'journalable_id' => $bookedSale->id,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $revAccount->id,
            'date' => now()->toDateString(),
            'description' => 'Penjualan QRIS #' . $bookedSale->id,
            'debit' => 0,
            'credit' => 100000,
            'journalable_type' => Sale::class,
            'journalable_id' => $bookedSale->id,
        ]);
        SaleReturn::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'sale_id' => $bookedSale->id,
            'user_id' => $superadmin->id,
            'total_refund_amount' => 50000,
        ]);

        // 2) Sale UNBOOKED (late settlement: belum punya jurnal penjualan asli, belum ada refund gateway)
        //    -> origin = 'unbooked'
        //    -> unbooked_gateway_refund = 0
        //    -> remaining_reversible = 50000
        $unbookedSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'needs_reconciliation',
            'midtrans_order_id' => 'POS-R15-UNBOOKED-2',
            'gateway_refunded_amount' => 0,
            'gateway_refund_journaled_amount' => 0,
        ]);
        SaleDetail::create([
            'sale_id' => $unbookedSale->id,
            'product_id' => $product->id,
            'quantity' => 1,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 50000,
        ]);

        Sanctum::actingAs($superadmin);

        // Cek endpoint GET /api/v1/reports/sales (dipakai SalesHistory.jsx)
        $reportResponse = $this->getJson('/api/v1/reports/sales?per_page=20');
        $reportResponse->assertOk();
        $reportItems = collect($reportResponse->json('data'))->keyBy('id');

        $bookedReportRow = $reportItems->get($bookedSale->id);
        $this->assertNotNull($bookedReportRow);
        $this->assertSame('booked', $bookedReportRow['origin'] ?? null);
        $this->assertEquals(30000.0, (float) ($bookedReportRow['unbooked_gateway_refund'] ?? -1));
        $this->assertEquals(20000.0, (float) ($bookedReportRow['remaining_reversible'] ?? -1));

        $unbookedReportRow = $reportItems->get($unbookedSale->id);
        $this->assertNotNull($unbookedReportRow);
        $this->assertSame('unbooked', $unbookedReportRow['origin'] ?? null);
        $this->assertEquals(0.0, (float) ($unbookedReportRow['unbooked_gateway_refund'] ?? -1));
        $this->assertEquals(50000.0, (float) ($unbookedReportRow['remaining_reversible'] ?? -1));

        // Cek endpoint detail GET /api/v1/sales/{id} dan list GET /api/v1/sales
        $detailBooked = $this->getJson('/api/v1/sales/' . $bookedSale->id);
        $detailBooked->assertOk()
            ->assertJsonPath('data.origin', 'booked')
            ->assertJsonPath('data.unbooked_gateway_refund', 30000)
            ->assertJsonPath('data.remaining_reversible', 20000);

        $detailUnbooked = $this->getJson('/api/v1/sales/' . $unbookedSale->id);
        $detailUnbooked->assertOk()
            ->assertJsonPath('data.origin', 'unbooked')
            ->assertJsonPath('data.unbooked_gateway_refund', 0)
            ->assertJsonPath('data.remaining_reversible', 50000);

        $listSales = $this->getJson('/api/v1/sales?payment_status=needs_reconciliation');
        $listSales->assertOk();
        $listItems = collect($listSales->json('data'))->keyBy('id');
        $this->assertSame('booked', $listItems->get($bookedSale->id)['origin'] ?? null);
        $this->assertSame('unbooked', $listItems->get($unbookedSale->id)['origin'] ?? null);
    }
}
