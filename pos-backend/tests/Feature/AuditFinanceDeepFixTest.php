<?php

namespace Tests\Feature;

use App\Events\StoreDataUpdated;
use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Category;
use App\Models\JournalEntry;
use App\Models\Material;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\ProductPlanning;
use App\Models\Production;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\Store;
use App\Models\Supplier;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditFinanceDeepFixTest extends TestCase
{
    use RefreshDatabase;

    private function createStoreWithAdmin(string $slug): array
    {
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);

        $store = Store::create([
            'name' => 'Toko ' . strtoupper($slug),
            'slug' => $slug,
            'code' => strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $slug), 0, 8)),
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($store);

        $superadmin = User::factory()->create([
            'store_id' => $store->id,
            'email' => "admin.{$slug}@example.com",
        ]);
        $superadmin->assignRole('Superadmin');

        return [$store, $superadmin];
    }

    #[Test]
    public function bug1_profit_allocation_history_keeps_entries_with_custom_freeform_descriptions(): void
    {
        [$store, $superadmin] = $this->createStoreWithAdmin('fin-bug1');
        Sanctum::actingAs($superadmin);

        $kas = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1101')->firstOrFail();
        $bank = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1102')->firstOrFail();
        $rev = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '4101')->firstOrFail();

        // Seed omzet 500.000 di Kas Utama dan 500.000 di Bank Toko (total laba 1.000.000)
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $kas->id,
            'date' => now()->toDateString(),
            'debit' => 500000,
            'credit' => 0,
            'description' => 'Penjualan tunai',
            'journalable_type' => Sale::class,
            'journalable_id' => 1,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $bank->id,
            'date' => now()->toDateString(),
            'debit' => 500000,
            'credit' => 0,
            'description' => 'Penjualan non-tunai',
            'journalable_type' => Sale::class,
            'journalable_id' => 2,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $rev->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 1000000,
            'description' => 'Pendapatan penjualan',
            'journalable_type' => Sale::class,
            'journalable_id' => 1,
        ]);

        // 1. tarik_tunai dengan kata "Transfer" pada catatan bebas
        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tarik_tunai',
            'amount' => 100000,
            'description' => 'Transfer ke keluarga untuk belanja',
        ])->assertOk();

        // 2. tabung_bank dengan catatan bebas tanpa kata "Tabung"
        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tabung_bank',
            'account_id' => $bank->id,
            'amount' => 150000,
            'description' => 'Simpan ke BCA operasional',
        ])->assertOk();

        // 3. tarik_bank dengan catatan bebas tanpa kata "Cairkan"/"Transfer"
        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tarik_bank',
            'account_id' => $bank->id,
            'amount' => 200000,
            'description' => 'Keperluan pribadi pemilik',
        ])->assertOk();

        // 4. reinvestasi dengan catatan bebas tanpa kata "Reinvestasi"
        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'reinvestasi',
            'amount' => 50000,
            'description' => 'Tambah modal kerja cabang',
        ])->assertOk();

        $historyRes = $this->getJson('/api/v1/profits/history')->assertOk();
        $items = collect($historyRes->json());

        $this->assertCount(4, $items, 'Semua 4 transaksi alokasi laba dengan catatan bebas wajib muncul di history.');
        $this->assertTrue($items->contains(fn ($row) => $row['type'] === 'Ambil Tunai' && (float) $row['amount'] === 100000.0));
        $this->assertTrue($items->contains(fn ($row) => $row['type'] === 'Tabung ke Bank' && (float) $row['amount'] === 150000.0));
        $this->assertTrue($items->contains(fn ($row) => $row['type'] === 'Cairkan dari Bank' && (float) $row['amount'] === 200000.0));
        $this->assertTrue($items->contains(fn ($row) => $row['type'] === 'Reinvestasi Modal' && (float) $row['amount'] === 50000.0));
    }

    #[Test]
    public function bug2_purchase_return_handles_fractional_rounding_to_zero_payable_and_skips_zero_cost_journals(): void
    {
        [$store, $superadmin] = $this->createStoreWithAdmin('fin-bug2');
        Sanctum::actingAs($superadmin);

        $supplier = Supplier::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'name' => 'Supplier Bahan',
        ]);
        $material = Material::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'name' => 'Biji Kopi Arabika',
            'unit' => 'kg',
            'stock' => 0,
            'cost' => 10001,
        ]);

        // PO 1 kg x 10.001 -> diretur dalam 3 tahap pecahan (0.3333 + 0.3333 + 0.3334 = 1.0000)
        // Tanpa pembulatan 2 desimal + toleransi akhir: total retur 3333.33 + 3333.33 + 3334.33 = 10000.99 < 10001.00 -> PO gagal paid & hutang 2101 sisa 0.01!
        $poRes = $this->postJson('/api/v1/product-plannings', [
            'supplier_id' => $supplier->id,
            'notes' => 'PO bahan pecahan',
            'details' => [
                ['item_type' => 'material', 'item_id' => $material->id, 'quantity' => 1, 'price_per_unit' => 10001],
            ],
        ])->assertCreated();

        $planId = (int) $poRes->json('id');
        $detailId = (int) $poRes->json('details.0.id');

        $this->postJson("/api/v1/product-plannings/{$planId}/receive")->assertOk();

        foreach ([0.3333, 0.3333, 0.3334] as $idx => $qty) {
            $this->postJson("/api/v1/product-plannings/{$planId}/returns", [
                'items' => [
                    ['detail_id' => $detailId, 'quantity' => $qty],
                ],
                'notes' => 'Retur tahap ' . ($idx + 1),
            ])->assertCreated();
        }

        $plan = ProductPlanning::withoutGlobalScopes()->findOrFail($planId);
        $this->assertSame('paid', $plan->payment_status, 'PO yang diretur penuh 100% harus otomatis berstatus paid.');

        $payableAcc = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '2101')->firstOrFail();
        $payableBal = (float) JournalEntry::withoutGlobalScopes()
            ->where('account_id', $payableAcc->id)
            ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as bal')
            ->value('bal');
        $this->assertEqualsWithDelta(0.0, $payableBal, 0.001, 'Saldo hutang 2101 harus tepat 0 setelah retur penuh.');

        // Pastikan jurnal seimbang total Debit === total Kredit
        $totals = JournalEntry::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->selectRaw('COALESCE(SUM(debit), 0) as d, COALESCE(SUM(credit), 0) as c')
            ->first();
        $this->assertEqualsWithDelta((float) $totals->d, (float) $totals->c, 0.001);

        // PO bernilai Rp 0 tidak boleh menulis baris jurnal bernilai 0
        $freePoRes = $this->postJson('/api/v1/product-plannings', [
            'supplier_id' => $supplier->id,
            'notes' => 'PO sampel gratis',
            'details' => [
                ['item_type' => 'material', 'item_id' => $material->id, 'quantity' => 1, 'price_per_unit' => 0],
            ],
        ])->assertCreated();
        $freePoId = (int) $freePoRes->json('id');
        $freeDetailId = (int) $freePoRes->json('details.0.id');

        $beforeJournals = JournalEntry::withoutGlobalScopes()->where('store_id', $store->id)->count();
        $this->postJson("/api/v1/product-plannings/{$freePoId}/receive")->assertOk();
        $this->postJson("/api/v1/product-plannings/{$freePoId}/returns", [
            'items' => [['detail_id' => $freeDetailId, 'quantity' => 1]],
            'notes' => 'Retur sampel gratis',
        ])->assertCreated();
        $afterJournals = JournalEntry::withoutGlobalScopes()->where('store_id', $store->id)->count();
        $this->assertSame($beforeJournals, $afterJournals, 'PO & retur bernilai Rp 0 tidak boleh menulis jurnal bernilai 0.');
    }

    #[Test]
    public function bug3_developer_without_store_id_is_blocked_from_profit_allocation_and_balance_sheet(): void
    {
        $this->createStoreWithAdmin('fin-bug3');

        $developer = User::factory()->create([
            'store_id' => null,
            'email' => 'dev.bug3@example.com',
        ]);
        $developer->assignRole('Developer');
        Sanctum::actingAs($developer);

        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'reinvestasi',
            'amount' => 10000,
        ])->assertStatus(403);

        $this->getJson('/api/v1/profits/history')->assertStatus(403);

        $this->getJson('/api/v1/reports/balance-sheet?date=' . now()->toDateString())->assertStatus(403);
    }

    #[Test]
    public function bug4_cash_sale_return_by_superadmin_reduces_cashier_session_expected_cash(): void
    {
        [$store, $superadmin] = $this->createStoreWithAdmin('fin-bug4');

        $kasir = User::factory()->create([
            'store_id' => $store->id,
            'email' => 'kasir.bug4@example.com',
        ]);
        $kasir->assignRole('Kasir');

        $cat = Category::withoutGlobalScopes()->create(['store_id' => $store->id, 'name' => 'Minuman']);
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'category_id' => $cat->id,
            'name' => 'Latte',
            'price' => 50000,
            'cost' => 20000,
            'stock' => 10,
        ]);
        $cashPm = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('type', 'cash')
            ->firstOrFail();

        // Seed modal awal Kas Fisik 1101 (Rp 200.000) agar validasi buka sesi ketat terpenuhi
        $kas1101 = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1101')->firstOrFail();
        $eq3101 = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '3101')->firstOrFail();
        JournalEntry::withoutGlobalScopes()->create(['store_id' => $store->id, 'account_id' => $kas1101->id, 'journalable_type' => Account::class, 'journalable_id' => $kas1101->id, 'date' => now()->toDateString(), 'debit' => 200000, 'credit' => 0, 'description' => 'Seed modal laci']);
        JournalEntry::withoutGlobalScopes()->create(['store_id' => $store->id, 'account_id' => $eq3101->id, 'journalable_type' => Account::class, 'journalable_id' => $eq3101->id, 'date' => now()->toDateString(), 'debit' => 0, 'credit' => 200000, 'description' => 'Seed modal laci']);

        // 1. Kasir buka shift dengan saldo awal 200.000 dan jual 2 Latte tunai (100.000) -> expected 300.000
        Sanctum::actingAs($kasir);
        $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 200000])->assertCreated();

        $saleRes = $this->postJson('/api/v1/sales', [
            'payment_method_id' => $cashPm->id,
            'details' => [['product_id' => $product->id, 'quantity' => 2]],
        ])->assertCreated();
        $saleId = (int) ($saleRes->json('data.id') ?? $saleRes->json('id'));

        // 2. Superadmin memproses retur 1 Latte (50.000 tunai diambil dari laci kasir)
        Sanctum::actingAs($superadmin);
        $this->postJson("/api/v1/sales/{$saleId}/returns", [
            'details' => [['product_id' => $product->id, 'quantity' => 1]],
            'notes' => 'Retur oleh superadmin saat kasir shift',
        ])->assertCreated();

        // Cek dashboard active_cashiers -> expected_cash kasir harus 250.000 (200k + 100k - 50k)
        $dashRes = $this->getJson('/api/v1/dashboard')->assertOk();
        $activeRow = collect($dashRes->json('active_cashiers'))->firstWhere('user_id', $kasir->id);
        $this->assertNotNull($activeRow);
        $this->assertEquals(50000.0, (float) $activeRow['total_returns']);
        $this->assertEquals(250000.0, (float) $activeRow['expected_cash']);

        // 3. Kasir cek sesi aktif & tutup shift dengan uang fisik 250.000 -> selisih WAJIB 0, tanpa jurnal selisih 5102
        Sanctum::actingAs($kasir);
        $this->getJson('/api/v1/cashier-sessions/current')
            ->assertOk()
            ->assertJsonPath('data.total_returns', 50000)
            ->assertJsonPath('data.expected_cash', 250000);

        $closeRes = $this->postJson('/api/v1/cashier-sessions/close', [
            'closing_balance' => 250000,
        ])->assertOk();
        $this->assertEquals(0.0, (float) $closeRes->json('data.difference'));

        $shortageJournals = JournalEntry::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('journalable_type', CashierSession::class)
            ->count();
        $this->assertSame(0, $shortageJournals, 'Tidak boleh ada jurnal selisih kurang kasir ketika retur diproses Superadmin.');
    }

    #[Test]
    public function bug5_pay_purchase_defers_broadcast_via_after_commit(): void
    {
        [$store, $superadmin] = $this->createStoreWithAdmin('fin-bug5');
        Sanctum::actingAs($superadmin);

        $kas = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1101')->firstOrFail();
        $eq = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '3101')->firstOrFail();
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $kas->id,
            'date' => now()->toDateString(),
            'debit' => 500000,
            'credit' => 0,
            'description' => 'Modal awal',
            'journalable_type' => Account::class,
            'journalable_id' => $kas->id,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $eq->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 500000,
            'description' => 'Modal awal',
            'journalable_type' => Account::class,
            'journalable_id' => $eq->id,
        ]);

        $supplier = Supplier::withoutGlobalScopes()->create(['store_id' => $store->id, 'name' => 'Sup 5']);
        $material = Material::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'name' => 'Susu UHT',
            'unit' => 'liter',
            'stock' => 0,
            'cost' => 15000,
        ]);

        $po = $this->postJson('/api/v1/product-plannings', [
            'supplier_id' => $supplier->id,
            'details' => [['item_type' => 'material', 'item_id' => $material->id, 'quantity' => 2, 'price_per_unit' => 15000]],
        ])->assertCreated();
        $poId = (int) $po->json('id');
        $this->postJson("/api/v1/product-plannings/{$poId}/receive")->assertOk();

        // Simulasikan outer transaction rollback: StoreDataUpdated tidak boleh terkirim
        Event::fake([StoreDataUpdated::class]);
        try {
            DB::transaction(function () use ($poId, $kas) {
                $this->postJson("/api/v1/payments/purchase/{$poId}", [
                    'account_id' => $kas->id,
                ])->assertOk();
                throw new \RuntimeException('Force outer rollback');
            });
        } catch (\RuntimeException) {
            // expected rollback
        }

        Event::assertNotDispatched(StoreDataUpdated::class);
    }

    #[Test]
    public function bug7_finished_goods_inflow_uses_po_receive_date_not_detail_creation_date(): void
    {
        [$store, $superadmin] = $this->createStoreWithAdmin('fin-bug7');
        Sanctum::actingAs($superadmin);

        $supplier = Supplier::withoutGlobalScopes()->create(['store_id' => $store->id, 'name' => 'Sup 7']);
        $cat = Category::withoutGlobalScopes()->create(['store_id' => $store->id, 'name' => 'Snack']);
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'category_id' => $cat->id,
            'name' => 'Croissant',
            'price' => 25000,
            'cost' => 12000,
            'stock' => 0,
        ]);

        $poRes = $this->postJson('/api/v1/product-plannings', [
            'supplier_id' => $supplier->id,
            'details' => [['item_type' => 'product', 'item_id' => $product->id, 'quantity' => 5, 'price_per_unit' => 12000]],
        ])->assertCreated();
        $poId = (int) $poRes->json('id');

        // Mundurkan created_at & updated_at PO + detail ke 10 hari lalu (PO dibuat 10 hari lalu)
        $tenDaysAgo = now()->subDays(10)->format('Y-m-d H:i:s');
        DB::table('product_plannings')->where('id', $poId)->update(['created_at' => $tenDaysAgo, 'updated_at' => $tenDaysAgo]);
        DB::table('product_planning_details')->where('product_planning_id', $poId)->update(['created_at' => $tenDaysAgo, 'updated_at' => $tenDaysAgo]);

        // Terima PO hari ini -> product_plannings.updated_at berubah ke hari ini, detail tetap 10 hari lalu
        $this->postJson("/api/v1/product-plannings/{$poId}/receive")->assertOk();

        $today = now()->toDateString();
        $inflowRes = $this->getJson("/api/v1/reports/finished-goods-inflow?start_date={$today}&end_date={$today}")
            ->assertOk();
        $rows = collect($inflowRes->json());
        $this->assertCount(1, $rows);
        $this->assertStringStartsWith($today, (string) $rows->first()['date'], 'Tanggal barang masuk dari PO harus memakai tanggal penerimaan PO, bukan tanggal pembuatan detail.');
    }

    #[Test]
    public function bug8_tax_payment_index_pairs_distinct_cash_accounts_for_identical_payments(): void
    {
        [$store, $superadmin] = $this->createStoreWithAdmin('fin-bug8');
        Sanctum::actingAs($superadmin);

        $kas = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1101')->firstOrFail();
        $bank = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1102')->firstOrFail();
        $ppn = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '2102')->firstOrFail();

        // Seed saldo Kas 100k, Bank 100k, dan Titipan PPN 200k
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id, 'account_id' => $kas->id, 'date' => now()->toDateString(),
            'debit' => 100000, 'credit' => 0, 'description' => 'Kas PPN', 'journalable_type' => Sale::class, 'journalable_id' => 1,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id, 'account_id' => $bank->id, 'date' => now()->toDateString(),
            'debit' => 100000, 'credit' => 0, 'description' => 'Bank PPN', 'journalable_type' => Sale::class, 'journalable_id' => 2,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id, 'account_id' => $ppn->id, 'date' => now()->toDateString(),
            'debit' => 0, 'credit' => 200000, 'description' => 'PPN penjualan', 'journalable_type' => Sale::class, 'journalable_id' => 1,
        ]);

        // Setor 2x nominal & deskripsi identik, 1 dari 1101 dan 1 dari 1102
        $this->postJson('/api/v1/tax-payments', [
            'amount' => 50000,
            'account_id' => $kas->id,
        ])->assertOk();

        $this->postJson('/api/v1/tax-payments', [
            'amount' => 50000,
            'account_id' => $bank->id,
        ])->assertOk();

        $history = collect($this->getJson('/api/v1/tax-payments')->assertOk()->json('history'));
        $this->assertCount(2, $history);
        $codes = $history->pluck('cash_account_code')->sort()->values()->all();
        $this->assertSame(['1101', '1102'], $codes, 'Riwayat setoran PPN dengan deskripsi/nominal sama wajib mencocokkan akun kas masing-masing (1101 dan 1102).');
    }

    #[Test]
    public function bug9_account_transactions_summary_balance_is_not_corrupted_by_search_filter(): void
    {
        [$store, $superadmin] = $this->createStoreWithAdmin('fin-bug9');
        Sanctum::actingAs($superadmin);

        $kas = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1101')->firstOrFail();

        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id, 'account_id' => $kas->id, 'date' => now()->toDateString(),
            'debit' => 100000, 'credit' => 0, 'description' => 'Penjualan Kopi Susu', 'journalable_type' => Sale::class, 'journalable_id' => 1,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id, 'account_id' => $kas->id, 'date' => now()->toDateString(),
            'debit' => 0, 'credit' => 30000, 'description' => 'Beli Es Batu', 'journalable_type' => Account::class, 'journalable_id' => $kas->id,
        ]);

        $res = $this->getJson("/api/v1/accounts/{$kas->id}/transactions?search=Penjualan")->assertOk();

        // Daftar baris terfilter ke 1 entri yang cocok dengan "Penjualan"
        $this->assertCount(1, $res->json('entries.data'));
        // Namun saldo akun & summary tetap 70.000 (100k - 30k), tidak terdistorsi menjadi 100.000
        $this->assertEquals(70000.0, (float) $res->json('account.balance'));
        $this->assertEquals(100000.0, (float) $res->json('summary.total_debit'));
        $this->assertEquals(30000.0, (float) $res->json('summary.total_credit'));
    }
}
