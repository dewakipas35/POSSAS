<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Category;
use App\Models\JournalEntry;
use App\Models\Material;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\Setting;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Carbon\Carbon;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound6PolishTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function new_idempotent_migration_hardens_settings_unique_deduplicates_indexes_and_backfills_flags_safely(): void
    {
        $migrationPath = database_path('migrations/2026_12_14_000001_harden_legacy_indexes_and_flags_idempotently.php');
        $this->assertFileExists($migrationPath);

        $storeA = Store::first() ?? Store::create([
            'name' => 'Toko Polish A',
            'slug' => 'toko-polish-a',
            'code' => 'TPLA',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($storeA);

        $storeB = Store::create([
            'name' => 'Toko Polish B',
            'slug' => 'toko-polish-b',
            'code' => 'TPLB',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($storeB);

        // 1. Settings composite unique (store_id, key) harus aktif lintas DB (SQLite & MySQL)
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_server_key'],
            ['value' => 'GLOBAL-KEY']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => $storeA->id, 'key' => 'midtrans_server_key'],
            ['value' => 'STORE-A-KEY']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => $storeB->id, 'key' => 'midtrans_server_key'],
            ['value' => 'STORE-B-KEY']
        );
        $this->assertSame('STORE-A-KEY', Setting::withoutGlobalScopes()->where('store_id', $storeA->id)->where('key', 'midtrans_server_key')->value('value'));
        $this->assertSame('STORE-B-KEY', Setting::withoutGlobalScopes()->where('store_id', $storeB->id)->where('key', 'midtrans_server_key')->value('value'));

        // 2. Simulasikan data legacy sebelum migrasi hardening:
        //    - Akun Aset 11xx tanpa account_number (Kas Kecil Cabang, Piutang Usaha) tetap is_cash_account=false (hanya dicatat lewat Log::info untuk ditinjau Superadmin)
        //    - Akun Aset ber-account_number tetap is_cash_account=true
        //    - Akun 1103 tetap is_cash_account=false
        $unflaggedAsset11xxId = DB::table('accounts')->insertGetId([
            'store_id' => $storeA->id,
            'code' => '1105',
            'name' => 'Kas Kecil Cabang',
            'type' => 'Aset',
            'account_number' => null,
            'is_cash_account' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $receivableId = DB::table('accounts')->insertGetId([
            'store_id' => $storeA->id,
            'code' => '1106',
            'name' => 'Piutang Usaha',
            'type' => 'Aset',
            'account_number' => null,
            'is_cash_account' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $bankWithAccNumberId = DB::table('accounts')->insertGetId([
            'store_id' => $storeA->id,
            'code' => '1107',
            'name' => 'Bank BCA Operasional',
            'type' => 'Aset',
            'account_number' => '1234567890',
            'is_cash_account' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        //    - Metode kas kustom ("Kas Kecil") yang keliru tertandai is_system=true, system_code='cash'
        //    - Metode QRIS Statis yang keliru tertandai is_gateway=true, is_system=true, system_code='qris_midtrans'
        $customCashId = DB::table('payment_methods')->insertGetId([
            'store_id' => $storeA->id,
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
            'store_id' => $storeA->id,
            'name' => 'QRIS Statis Toko',
            'type' => 'non-cash',
            'is_gateway' => true,
            'is_system' => true,
            'system_code' => 'qris_midtrans',
            'is_active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        //    - Simulasikan duplikat historis pada accounts sebelum composite unique dibuat
        Schema::table('accounts', function (Blueprint $table) {
            $table->dropUnique('accounts_store_id_code_unique');
        });
        $dupOldId = DB::table('accounts')->insertGetId([
            'store_id' => $storeA->id,
            'code' => '1999',
            'name' => 'Akun Duplikat Lama',
            'type' => 'Aset',
            'is_cash_account' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $dupNewId = DB::table('accounts')->insertGetId([
            'store_id' => $storeA->id,
            'code' => '1999',
            'name' => 'Akun Duplikat Baru',
            'type' => 'Aset',
            'is_cash_account' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $migration = require $migrationPath;
        $migration->up();
        // Harus idempoten saat dijalankan kedua kali tanpa error
        $migration->up();

        // Verifikasi is_cash_account TIDAK diubah otomatis oleh migrasi hardening (R13)
        $this->assertFalse((bool) DB::table('accounts')->where('id', $unflaggedAsset11xxId)->value('is_cash_account'));
        $this->assertFalse((bool) DB::table('accounts')->where('id', $receivableId)->value('is_cash_account'));
        $this->assertTrue((bool) DB::table('accounts')->where('id', $bankWithAccNumberId)->value('is_cash_account'));
        $this->assertFalse((bool) DB::table('accounts')->where('store_id', $storeA->id)->where('code', '1103')->value('is_cash_account'));

        // Verifikasi koreksi flag payment_methods
        $customCash = DB::table('payment_methods')->where('id', $customCashId)->first();
        $this->assertFalse((bool) $customCash->is_gateway);
        $this->assertFalse((bool) $customCash->is_system);
        $this->assertNull($customCash->system_code);

        $staticQris = DB::table('payment_methods')->where('id', $staticQrisId)->first();
        $this->assertFalse((bool) $staticQris->is_gateway);
        $this->assertFalse((bool) $staticQris->is_system);
        $this->assertNull($staticQris->system_code);

        // Metode sistem asli (Tunai & QRIS Midtrans) tetap utuh
        $systemCash = DB::table('payment_methods')->where('store_id', $storeA->id)->where('name', 'Tunai')->first();
        $this->assertTrue((bool) $systemCash->is_system);
        $this->assertSame('cash', $systemCash->system_code);

        $systemQris = DB::table('payment_methods')->where('store_id', $storeA->id)->where('is_gateway', true)->first();
        $this->assertNotNull($systemQris);
        $this->assertTrue((bool) $systemQris->is_system);
        $this->assertSame('qris_midtrans', $systemQris->system_code);

        // Verifikasi deduplikasi defensif & pembuatan ulang composite unique index
        $this->assertSame('1999', DB::table('accounts')->where('id', $dupOldId)->value('code'));
        $this->assertSame("1999-dup-{$dupNewId}", DB::table('accounts')->where('id', $dupNewId)->value('code'));

        $accountIndexes = collect(Schema::getIndexes('accounts'));
        $this->assertTrue($accountIndexes->contains(
            fn ($idx) => !empty($idx['unique']) && array_values($idx['columns'] ?? []) === ['store_id', 'code']
        ));
    }

    #[Test]
    public function migration_2026_12_13_000001_backfills_store_id_on_sqlite_using_parameter_bindings(): void
    {
        $storeA = Store::first() ?? Store::create([
            'name' => 'Toko Backfill A',
            'slug' => 'toko-backfill-a',
            'code' => 'TBFA',
            'status' => 'active',
        ]);
        $storeB = Store::create([
            'name' => 'Toko Backfill B',
            'slug' => 'toko-backfill-b',
            'code' => 'TBFB',
            'status' => 'active',
        ]);

        $userA = User::factory()->create(['store_id' => $storeA->id]);
        $userB = User::factory()->create(['store_id' => $storeB->id]);

        $catA = Category::withoutGlobalScopes()->create(['store_id' => $storeA->id, 'name' => 'Kat A']);
        $catB = Category::withoutGlobalScopes()->create(['store_id' => $storeB->id, 'name' => 'Kat B']);

        $prodA = Product::withoutGlobalScopes()->create([
            'store_id' => $storeA->id,
            'category_id' => $catA->id,
            'name' => 'Prod A',
            'price' => 10000,
            'cost' => 5000,
            'stock' => 10,
        ]);
        $prodB = Product::withoutGlobalScopes()->create([
            'store_id' => $storeB->id,
            'category_id' => $catB->id,
            'name' => 'Prod B',
            'price' => 15000,
            'cost' => 7000,
            'stock' => 10,
        ]);

        $matA = Material::withoutGlobalScopes()->create([
            'store_id' => $storeA->id,
            'name' => 'Biji Kopi A',
            'unit' => 'gram',
            'stock' => 1000,
            'cost' => 50,
        ]);
        $matB = Material::withoutGlobalScopes()->create([
            'store_id' => $storeB->id,
            'name' => 'Biji Kopi B',
            'unit' => 'gram',
            'stock' => 1000,
            'cost' => 60,
        ]);

        // Sisipkan stock_movements dengan store_id = NULL untuk Product & Material lintas 2 toko
        $smProdA = DB::table('stock_movements')->insertGetId([
            'store_id' => null,
            'stockable_type' => Product::class,
            'stockable_id' => $prodA->id,
            'movement_type' => 'IN',
            'quantity' => 5,
            'sourceable_type' => Product::class,
            'sourceable_id' => $prodA->id,
            'notes' => 'Legacy movement prod A',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $smProdB = DB::table('stock_movements')->insertGetId([
            'store_id' => null,
            'stockable_type' => Product::class,
            'stockable_id' => $prodB->id,
            'movement_type' => 'OUT',
            'quantity' => 2,
            'sourceable_type' => Product::class,
            'sourceable_id' => $prodB->id,
            'notes' => 'Legacy movement prod B',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $smMatA = DB::table('stock_movements')->insertGetId([
            'store_id' => null,
            'stockable_type' => Material::class,
            'stockable_id' => $matA->id,
            'movement_type' => 'IN',
            'quantity' => 250.5,
            'sourceable_type' => Material::class,
            'sourceable_id' => $matA->id,
            'notes' => 'Legacy movement mat A',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $smMatB = DB::table('stock_movements')->insertGetId([
            'store_id' => null,
            'stockable_type' => Material::class,
            'stockable_id' => $matB->id,
            'movement_type' => 'OUT',
            'quantity' => 100.25,
            'sourceable_type' => Material::class,
            'sourceable_id' => $matB->id,
            'notes' => 'Legacy movement mat B',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Sisipkan stock_adjustments dengan store_id = NULL untuk Product & Material lintas 2 toko
        $saProdA = DB::table('stock_adjustments')->insertGetId([
            'store_id' => null,
            'product_id' => $prodA->id,
            'material_id' => null,
            'user_id' => $userA->id,
            'previous_stock' => 10,
            'new_stock' => 12,
            'notes' => 'Legacy adj prod A',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $saMatB = DB::table('stock_adjustments')->insertGetId([
            'store_id' => null,
            'product_id' => null,
            'material_id' => $matB->id,
            'user_id' => $userB->id,
            'previous_stock' => 1000,
            'new_stock' => 950.5,
            'notes' => 'Legacy adj mat B',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $migration = require database_path('migrations/2026_12_13_000001_harden_stock_tables_and_backfill_store_id.php');
        $migration->up();

        $this->assertSame($storeA->id, (int) DB::table('stock_movements')->where('id', $smProdA)->value('store_id'));
        $this->assertSame($storeB->id, (int) DB::table('stock_movements')->where('id', $smProdB)->value('store_id'));
        $this->assertSame($storeA->id, (int) DB::table('stock_movements')->where('id', $smMatA)->value('store_id'));
        $this->assertSame($storeB->id, (int) DB::table('stock_movements')->where('id', $smMatB)->value('store_id'));
        $this->assertSame($storeA->id, (int) DB::table('stock_adjustments')->where('id', $saProdA)->value('store_id'));
        $this->assertSame($storeB->id, (int) DB::table('stock_adjustments')->where('id', $saMatB)->value('store_id'));
    }

    #[Test]
    public function resolve_sale_reconciliation_rejects_accept_payment_whenever_gateway_refunded_amount_is_positive(): void
    {
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);

        $store = Store::first() ?? Store::create([
            'name' => 'Toko Recon Guard',
            'slug' => 'toko-recon-guard',
            'code' => 'TRGD',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($store);

        $superadmin = User::factory()->create(['store_id' => $store->id]);
        $superadmin->assignRole('Superadmin');
        Sanctum::actingAs($superadmin);

        $session = CashierSession::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'opening_balance' => 100000,
            'opened_at' => now()->subMinute(),
            'status' => 'open',
        ]);
        $qris = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('is_gateway', true)
            ->firstOrFail();
        $cat = Category::withoutGlobalScopes()->create(['store_id' => $store->id, 'name' => 'Kat Recon']);
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'category_id' => $cat->id,
            'name' => 'Produk Recon',
            'price' => 50000,
            'cost' => 20000,
            'stock' => 10,
        ]);

        // 1. UNBOOKED + Partial refund (gateway_refunded_amount = 20.000 dari 50.000, sesuai R7a):
        //    accept_payment memotong stok + membukukan penjualan + menjurnal selisih refund 20.000 secara seimbang
        $partialRefundRecon = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $qris->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'needs_reconciliation',
            'gateway_type' => 'platform_developer',
            'gateway_refunded_amount' => 20000,
            'midtrans_order_id' => 'POS-RECON-PARTIAL-1',
        ]);
        SaleDetail::create([
            'sale_id' => $partialRefundRecon->id,
            'product_id' => $product->id,
            'quantity' => 1,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 50000,
        ]);

        $partialRes = $this->postJson("/api/v1/sales/{$partialRefundRecon->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Terima transaksi late settlement dengan refund parsial 20k di Midtrans',
        ]);
        $partialRes->assertOk();
        $partialRefundRecon->refresh();
        $this->assertSame('paid', $partialRefundRecon->payment_status);
        $this->assertEquals(20000.0, (float) $partialRefundRecon->gateway_refund_journaled_amount);
        $this->assertEquals(9, $product->fresh()->stock);
        $partialJournals = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $partialRefundRecon->id)
            ->get();
        $this->assertEqualsWithDelta((float) $partialJournals->sum('debit'), (float) $partialJournals->sum('credit'), 0.01);

        // 2. Full refund (gateway_refunded_amount = 50.000 dari 50.000) -> WAJIB ditolak 422 & arahkan ke mark_refunded
        $fullRefundRecon = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $qris->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'needs_reconciliation',
            'gateway_type' => 'platform_developer',
            'gateway_refunded_amount' => 50000,
            'midtrans_order_id' => 'POS-RECON-FULL-1',
        ]);
        SaleDetail::create([
            'sale_id' => $fullRefundRecon->id,
            'product_id' => $product->id,
            'quantity' => 1,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 50000,
        ]);

        $fullRes = $this->postJson("/api/v1/sales/{$fullRefundRecon->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Coba terima transaksi dengan refund penuh di Midtrans',
        ]);
        $fullRes->assertStatus(422);
        $this->assertStringContainsString('mark_refunded', (string) $fullRes->json('message'));
        $this->assertSame('needs_reconciliation', $fullRefundRecon->fresh()->payment_status);
        $this->assertEquals(9, $product->fresh()->stock);
        $this->assertSame(0, JournalEntry::withoutGlobalScopes()->where('journalable_type', Sale::class)->where('journalable_id', $fullRefundRecon->id)->count());

        // 3. Tanpa refund (gateway_refunded_amount = 0) -> accept_payment tetap berhasil
        $cleanRecon = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $qris->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'needs_reconciliation',
            'gateway_type' => 'platform_developer',
            'gateway_refunded_amount' => 0,
            'midtrans_order_id' => 'POS-RECON-CLEAN-1',
        ]);
        SaleDetail::create([
            'sale_id' => $cleanRecon->id,
            'product_id' => $product->id,
            'quantity' => 1,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 50000,
        ]);

        $this->postJson("/api/v1/sales/{$cleanRecon->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Dana settlement terkonfirmasi masuk tanpa refund',
        ])->assertOk();

        $this->assertSame('paid', $cleanRecon->fresh()->payment_status);
        $this->assertEquals(8, $product->fresh()->stock);
        $this->assertGreaterThan(0, JournalEntry::withoutGlobalScopes()->where('journalable_type', Sale::class)->where('journalable_id', $cleanRecon->id)->count());
    }

    #[Test]
    public function timezone_shift_recomputes_automatic_profit_allocation_date_while_preserving_manual_tax_payment_date(): void
    {
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);

        $store = Store::first() ?? Store::create([
            'name' => 'Toko Manual Date',
            'slug' => 'toko-manual-date',
            'code' => 'TMDT',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($store);

        $superadmin = User::factory()->create(['store_id' => $store->id]);
        $superadmin->assignRole('Superadmin');
        Sanctum::actingAs($superadmin);

        $cashAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1101')->firstOrFail();
        $taxAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '2102')->firstOrFail();
        $revAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '4101')->firstOrFail();

        // Seed saldo kas, pendapatan, dan kewajiban PPN sebelum cutover
        Carbon::setTestNow(Carbon::parse('2026-01-09 10:00:00'));
        try {
            JournalEntry::create([
                'store_id' => $store->id,
                'account_id' => $cashAccount->id,
                'date' => '2026-01-09',
                'debit' => 500000,
                'credit' => 0,
                'description' => 'Seed kas',
                'journalable_type' => Store::class,
                'journalable_id' => $store->id,
            ]);
            JournalEntry::create([
                'store_id' => $store->id,
                'account_id' => $revAccount->id,
                'date' => '2026-01-09',
                'debit' => 0,
                'credit' => 450000,
                'description' => 'Seed pendapatan',
                'journalable_type' => Store::class,
                'journalable_id' => $store->id,
            ]);
            JournalEntry::create([
                'store_id' => $store->id,
                'account_id' => $taxAccount->id,
                'date' => '2026-01-09',
                'debit' => 0,
                'credit' => 50000,
                'description' => 'Seed PPN',
                'journalable_type' => Store::class,
                'journalable_id' => $store->id,
            ]);

            // Pada 2026-01-10 18:30:00 UTC (= 2026-01-11 01:30:00 WIB):
            // 1) Alokasi Laba otomatis (journalable_type = Account::class, date = now()) -> date HARUS ikut dihitung ulang ke 2026-01-11
            // 2) Setor Pajak manual (user memilih date = '2026-01-10', kebetulan sama dengan tanggal UTC!) -> date HARUS TETAP 2026-01-10
            Carbon::setTestNow(Carbon::parse('2026-01-10 18:30:00'));

            $this->postJson('/api/v1/profits/allocate', [
                'action_type' => 'reinvestasi',
                'amount' => 100000,
                'description' => 'Reinvestasi Laba Malam',
            ])->assertOk();

            $this->postJson('/api/v1/tax-payments', [
                'amount' => 20000,
                'account_id' => $cashAccount->id,
                'date' => '2026-01-10',
                'notes' => 'Setor PPN tanggal manual sama dengan UTC',
            ])->assertOk();
        } finally {
            Carbon::setTestNow();
        }

        $profitEntries = DB::table('journal_entries')
            ->where('store_id', $store->id)
            ->where('description', 'Reinvestasi Laba Malam')
            ->get();
        $this->assertCount(2, $profitEntries);
        $this->assertSame(Account::class, $profitEntries->first()->journalable_type);

        $taxEntries = DB::table('journal_entries')
            ->where('store_id', $store->id)
            ->where('description', 'like', 'Penyetoran PPN ke Kas Negara%')
            ->get();
        $this->assertCount(2, $taxEntries);
        $this->assertSame(Account::class, $taxEntries->first()->journalable_type);

        $exitCode = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--before' => '2026-01-11 00:00:00',
            '--allow-live' => true,
        ]);
        $this->assertSame(0, $exitCode);

        // ProfitAllocation otomatis (journalable_type = Account::class, is_manual_date = false) -> date bergeser ke 2026-01-11!
        foreach ($profitEntries as $pe) {
            $updated = DB::table('journal_entries')->where('id', $pe->id)->first();
            $this->assertSame('2026-01-11', substr((string) $updated->date, 0, 10));
            $this->assertSame('2026-01-11 01:30:00', (string) $updated->created_at);
        }

        // TaxPayment berdate-manual (is_manual_date = true) -> date TETAP 2026-01-10, hanya created_at yang bergeser +7 jam!
        foreach ($taxEntries as $te) {
            $updated = DB::table('journal_entries')->where('id', $te->id)->first();
            $this->assertSame('2026-01-10', substr((string) $updated->date, 0, 10));
            $this->assertSame('2026-01-11 01:30:00', (string) $updated->created_at);
        }
    }
}
