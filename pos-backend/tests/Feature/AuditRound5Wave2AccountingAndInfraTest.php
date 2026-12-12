<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Category;
use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\PayoutRequest;
use App\Models\Product;
use App\Models\Production;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\SaleReturn;
use App\Models\Setting;
use App\Models\Store;
use App\Models\User;
use App\Models\Voucher;
use App\Services\MidtransIrisService;
use App\Services\MidtransService;
use App\Services\StoreInitializerService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Sleep;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound5Wave2AccountingAndInfraTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;
    protected User $cashier;
    protected User $developer;
    protected PaymentMethod $cashMethod;
    protected PaymentMethod $qrisMethod;
    protected Category $category;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko Wave 2',
            'slug' => 'toko-wave-2',
            'code' => 'TWV2',
            'status' => 'active',
            'tax_rate_percent' => 0,
            'payout_bank_name' => 'BCA',
            'payout_account_number' => '1234567890',
            'payout_account_holder' => 'Owner Wave 2',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_wave2',
            'email' => 'owner.wave2@example.com',
            'password' => Hash::make('OwnerWave2!'),
        ]);
        $this->superadmin->assignRole('Superadmin');

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_wave2',
            'email' => 'kasir.wave2@example.com',
            'password' => Hash::make('KasirWave2!'),
        ]);
        $this->cashier->assignRole('Kasir');

        $this->developer = User::factory()->create([
            'store_id' => null,
            'username' => 'dev_wave2',
            'email' => 'dev.wave2@example.com',
            'password' => Hash::make('DevWave2!'),
        ]);
        $this->developer->assignRole('Developer');

        $this->cashMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('type', 'cash')
            ->firstOrFail();

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->category = Category::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Kategori W2',
        ]);

        // Set platform Midtrans global key for deterministic webhook signatures
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_server_key'],
            ['value' => 'Mid-server-GLOBAL-W2']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_mdr_percent'],
            ['value' => '0.7']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'platform_fee_percent'],
            ['value' => '0.3']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'platform_fee_fixed'],
            ['value' => '0']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'platform_payout_fee'],
            ['value' => '2500']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'platform_min_payout'],
            ['value' => '10000']
        );
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    protected function createProduct(string $name, float $price, float $cost, int $stock = 50): Product
    {
        return Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'category_id' => $this->category->id,
            'name' => $name,
            'price' => $price,
            'cost' => $cost,
            'stock' => $stock,
        ]);
    }

    protected function openSession(User $user, float $opening = 100000): CashierSession
    {
        return CashierSession::withoutGlobalScopes()->create([
            'store_id' => $user->store_id,
            'user_id' => $user->id,
            'opening_balance' => $opening,
            'opened_at' => now()->subMinute(),
            'status' => 'open',
        ]);
    }

    protected function buildSignature(string $orderId, string $statusCode, string $grossAmount, string $serverKey): string
    {
        return hash('sha512', $orderId . $statusCode . $grossAmount . $serverKey);
    }

    #[Test]
    public function reset_store_archives_terminal_payouts_so_post_reset_qris_balance_is_not_trapped(): void
    {
        Sanctum::actingAs($this->superadmin);

        $session = $this->openSession($this->superadmin);

        // Pre-reset QRIS sale + completed payout
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 200000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 200000,
            'payment_status' => 'paid',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-PRE-RESET-1',
            'midtrans_transaction_id' => 'TX-PRE-1',
            'mdr_fee_amount' => 1400,
            'platform_fee_amount' => 600,
        ]);

        $oldPayout = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'amount' => 198000,
            'fee_amount' => 2500,
            'net_amount' => 195500,
            'bank_name' => 'BCA',
            'account_number' => '1234567890',
            'account_holder' => 'Owner Wave 2',
            'status' => 'completed',
            'payout_type' => 'platform_developer',
        ]);

        // Reset data toko
        $this->postJson('/api/v1/settings/reset-store', [
            'current_password' => 'OwnerWave2!',
        ])->assertOk();

        // Payout historis TETAP ada untuk audit, tetapi ditandai archived_at
        $oldPayout->refresh();
        $this->assertNotNull($oldPayout->archived_at);
        $this->assertSame('completed', $oldPayout->status);

        // Penjualan QRIS baru pasca-reset
        $newSession = $this->openSession($this->superadmin);
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $newSession->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'paid',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-POST-RESET-1',
            'midtrans_transaction_id' => 'TX-POST-1',
            'mdr_fee_amount' => 700,
            'platform_fee_amount' => 300,
        ]);

        $summary = $this->getJson('/api/v1/payouts/summary')->assertOk()->json();
        // Available balance harus 99,000 (100,000 - 1,000 fee), TIDAK terjebak oleh payout pra-reset 198,000!
        $this->assertEquals(99000.0, (float) ($summary['financials']['available_balance'] ?? -1));
        $this->assertEquals(0.0, (float) ($summary['financials']['completed_amount'] ?? -1));
    }

    #[Test]
    public function settings_metadata_exposes_flags_without_secrets_and_blank_save_preserves_custom_keys(): void
    {
        Sanctum::actingAs($this->superadmin);

        // 1. Simpan custom Midtrans keys
        $this->postJson('/api/v1/settings', [
            'settings' => [
                'store_name' => 'Toko Custom Key',
                'midtrans_server_key' => 'Mid-server-CUSTOM-STORE-999',
                'midtrans_client_key' => 'Mid-client-CUSTOM-STORE-999',
                'midtrans_is_production' => true,
                'midtrans_merchant_id' => 'G999888777',
            ],
        ])->assertOk();

        $indexRes = $this->getJson('/api/v1/settings')->assertOk()->json();
        $this->assertTrue((bool) ($indexRes['has_custom_midtrans_key'] ?? false));
        $this->assertTrue((bool) ($indexRes['has_custom_midtrans_client_key'] ?? false));
        $this->assertTrue((bool) ($indexRes['midtrans_is_production'] ?? false));
        $this->assertSame('G999888777', $indexRes['midtrans_merchant_id'] ?? null);
        $this->assertArrayNotHasKey('midtrans_server_key', $indexRes);
        $this->assertArrayNotHasKey('midtrans_client_key', $indexRes);

        // 2. Simpan pengaturan umum dengan key kosong -> key tersimpan TIDAK BOLEH terhapus!
        $this->postJson('/api/v1/settings', [
            'settings' => [
                'store_name' => 'Toko Custom Key Renamed',
                'midtrans_server_key' => '',
                'midtrans_client_key' => '',
            ],
        ])->assertOk();

        $savedServerKey = Setting::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('key', 'midtrans_server_key')
            ->value('value');
        $this->assertSame('Mid-server-CUSTOM-STORE-999', $savedServerKey);

        // 3. Reset eksplisit dengan clear_custom_midtrans_keys: true -> barulah key dihapus
        $this->postJson('/api/v1/settings', [
            'settings' => [
                'clear_custom_midtrans_keys' => true,
            ],
        ])->assertOk();

        $this->assertNull(
            Setting::withoutGlobalScopes()
                ->where('store_id', $this->store->id)
                ->where('key', 'midtrans_server_key')
                ->value('value')
        );
        $afterClear = $this->getJson('/api/v1/settings')->assertOk()->json();
        $this->assertFalse((bool) ($afterClear['has_custom_midtrans_key'] ?? true));
    }

    #[Test]
    public function sale_return_prorated_voucher_rounding_zero_cost_and_cumulative_ppn_cap_keep_journal_balanced(): void
    {
        $this->store->update(['tax_rate_percent' => 11]);
        $this->superadmin->refresh();
        Sanctum::actingAs($this->superadmin);

        $this->openSession($this->superadmin, 500000);

        // Produk A dengan cost 0 (sah), Produk B dengan cost 10000
        $prodA = $this->createProduct('Produk Gratis HPP', 10000, 0, 20);
        $prodB = $this->createProduct('Produk Normal', 20000, 10000, 20);

        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'VOUCH1001',
            'type' => 'fixed',
            'value' => 1001, // 1001 * (10000/30000) = 333.666... & 667.333...
            'is_active' => true,
        ]);

        $saleRes = $this->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'voucher_code' => 'VOUCH1001',
            'details' => [
                ['product_id' => $prodA->id, 'quantity' => 1],
                ['product_id' => $prodB->id, 'quantity' => 1],
            ],
        ])->assertCreated();

        $sale = Sale::withoutGlobalScopes()->findOrFail($saleRes->json('data.id'));

        // Ubah cost Produk A setelah transaksi agar terbukti retur memakai cost_per_unit === 0 historis
        $prodA->update(['cost' => 7500]);

        // Retur item A terlebih dahulu
        $ret1Res = $this->postJson("/api/v1/sales/{$sale->id}/returns", [
            'details' => [
                ['product_id' => $prodA->id, 'quantity' => 1],
            ],
            'notes' => 'Retur item A',
        ])->assertCreated();
        $ret1Id = $ret1Res->json('data.id');

        // Cek jurnal Retur 1 seimbang & tidak membalik HPP Rp 7.500 (karena cost historis = 0)
        $ret1Entries = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', SaleReturn::class)
            ->where('journalable_id', $ret1Id)
            ->get();
        $this->assertEqualsWithDelta((float) $ret1Entries->sum('debit'), (float) $ret1Entries->sum('credit'), 0.001);
        $cogsAccount = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '5101')->firstOrFail();
        $this->assertEquals(0.0, (float) $ret1Entries->where('account_id', $cogsAccount->id)->sum('credit'));

        // Retur item B (sisa seluruh transaksi)
        $ret2Res = $this->postJson("/api/v1/sales/{$sale->id}/returns", [
            'details' => [
                ['product_id' => $prodB->id, 'quantity' => 1],
            ],
            'notes' => 'Retur item B',
        ])->assertCreated();
        $ret2Id = $ret2Res->json('data.id');

        $ret2Entries = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', SaleReturn::class)
            ->where('journalable_id', $ret2Id)
            ->get();
        $this->assertEqualsWithDelta((float) $ret2Entries->sum('debit'), (float) $ret2Entries->sum('credit'), 0.001);

        // Kumulatif PPN yang dibalik TIDAK BOLEH melebihi tax_amount transaksi asli
        $taxAccount = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '2102')->firstOrFail();
        $totalTaxReversed = (float) JournalEntry::withoutGlobalScopes()
            ->where('account_id', $taxAccount->id)
            ->where('journalable_type', SaleReturn::class)
            ->whereIn('journalable_id', [$ret1Id, $ret2Id])
            ->sum('debit');
        $this->assertLessThanOrEqual((float) $sale->tax_amount + 0.01, $totalTaxReversed);
    }

    #[Test]
    public function midtrans_reconciliation_blocks_accept_when_refunded_flags_manual_conflict_reverses_discount_and_excludes_from_tax_payments(): void
    {
        $this->store->update(['tax_rate_percent' => 11]);
        $this->superadmin->refresh();
        Sanctum::actingAs($this->superadmin);

        $session = $this->openSession($this->superadmin, 500000);
        $prod = $this->createProduct('Produk QRIS Diskon', 100000, 40000, 10);

        // --- A. needs_reconciliation yang sudah di-refund penuh DITOLAK untuk accept_payment ---
        $refundedReconSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'needs_reconciliation',
            'gateway_type' => 'platform_developer',
            'gateway_refunded_amount' => 50000,
            'midtrans_order_id' => 'POS-RECON-REFUNDED-1',
        ]);

        $reconRejectRes = $this->postJson("/api/v1/sales/{$refundedReconSale->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Coba terima yang sudah di-refund',
        ])->assertStatus(422);
        $this->assertStringContainsString('mark_refunded', (string) $reconRejectRes->json('message'));

        // --- B. Paid QRIS sale dengan diskon + PPN menerima Full Refund -> 5103 ikut dibalik, net 4101/2102/5103 == 0, & TaxPaymentController tidak menganggapnya setor pajak ---
        $discountedSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 10000,
            'tax_amount' => 8919, // 11% inclusive dari 90000
            'final_amount' => 90000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-DISC-REFUND-1',
        ]);
        SaleDetail::create([
            'sale_id' => $discountedSale->id,
            'product_id' => $prod->id,
            'quantity' => 1,
            'price_per_unit' => 100000,
            'cost_per_unit' => 40000,
            'subtotal' => 100000,
        ]);

        $globalKey = 'Mid-server-GLOBAL-W2';
        Http::fake([
            '*/v2/POS-DISC-REFUND-1/status' => Http::sequence()
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-DISC-REFUND-1',
                    'transaction_id' => 'TX-DISC-1',
                    'transaction_status' => 'settlement',
                    'payment_type' => 'qris',
                    'gross_amount' => '90000.00',
                ], 200)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-DISC-REFUND-1',
                    'transaction_id' => 'TX-DISC-1',
                    'transaction_status' => 'refund',
                    'payment_type' => 'qris',
                    'gross_amount' => '90000.00',
                    'refund_amount' => '90000.00',
                ], 200),
        ]);

        // Settle dulu via webhook
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-DISC-REFUND-1',
            'status_code' => '200',
            'gross_amount' => '90000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-DISC-1',
            'payment_type' => 'qris',
            'signature_key' => $this->buildSignature('POS-DISC-REFUND-1', '200', '90000.00', $globalKey),
        ])->assertOk();

        // Kemudian full refund via webhook
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-DISC-REFUND-1',
            'status_code' => '200',
            'gross_amount' => '90000.00',
            'transaction_status' => 'refund',
            'transaction_id' => 'TX-DISC-1',
            'payment_type' => 'qris',
            'refund_amount' => '90000.00',
            'signature_key' => $this->buildSignature('POS-DISC-REFUND-1', '200', '90000.00', $globalKey),
        ])->assertOk();

        $discountedSale->refresh();
        $this->assertSame('refunded', $discountedSale->payment_status);

        $saleJournals = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $discountedSale->id)
            ->get();

        // Total seluruh jurnal transaksi + refund harus tepat seimbang
        $this->assertEqualsWithDelta((float) $saleJournals->sum('debit'), (float) $saleJournals->sum('credit'), 0.01);

        $acc4101 = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '4101')->firstOrFail();
        $acc5103 = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '5103')->firstOrFail();
        $acc2102 = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '2102')->firstOrFail();

        $this->assertEqualsWithDelta(0.0, (float) $saleJournals->where('account_id', $acc4101->id)->sum('credit') - (float) $saleJournals->where('account_id', $acc4101->id)->sum('debit'), 0.01);
        $this->assertEqualsWithDelta(0.0, (float) $saleJournals->where('account_id', $acc5103->id)->sum('debit') - (float) $saleJournals->where('account_id', $acc5103->id)->sum('credit'), 0.01);
        $this->assertEqualsWithDelta(0.0, (float) $saleJournals->where('account_id', $acc2102->id)->sum('credit') - (float) $saleJournals->where('account_id', $acc2102->id)->sum('debit'), 0.01);

        // TaxPaymentController::index tidak boleh menganggap pembalikan PPN refund Midtrans sebagai setoran pajak resmi!
        $taxSummary = $this->getJson('/api/v1/tax-payments')->assertOk()->json();
        $this->assertEquals(0.0, (float) ($taxSummary['summary']['total_tax_paid'] ?? -1));
        $this->assertCount(0, $taxSummary['history'] ?? []);

        // --- C. Konflik Retur POS manual + Full Refund Midtrans -> needs_reconciliation tanpa restock/jurnal ganda ---
        $prod2 = $this->createProduct('Produk Konflik Retur', 50000, 20000, 10);
        $conflictSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-CONFLICT-1',
        ]);
        SaleDetail::create([
            'sale_id' => $conflictSale->id,
            'product_id' => $prod2->id,
            'quantity' => 2,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 100000,
        ]);

        Http::fake([
            '*/v2/POS-CONFLICT-1/status' => Http::sequence()
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-CONFLICT-1',
                    'transaction_id' => 'TX-CONF-1',
                    'transaction_status' => 'settlement',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                ], 200)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-CONFLICT-1',
                    'transaction_id' => 'TX-CONF-1',
                    'transaction_status' => 'refund',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                    'refund_amount' => '100000.00',
                ], 200),
        ]);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-CONFLICT-1',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-CONF-1',
            'payment_type' => 'qris',
            'signature_key' => $this->buildSignature('POS-CONFLICT-1', '200', '100000.00', $globalKey),
        ])->assertOk();

        // Stok dari 10 -> 8
        $this->assertEquals(8, $prod2->fresh()->stock);

        // Kasir membuat retur manual 1 pcs (Rp 50.000) -> stok jadi 9
        $this->postJson("/api/v1/sales/{$conflictSale->id}/returns", [
            'details' => [['product_id' => $prod2->id, 'quantity' => 1]],
            'notes' => 'Retur manual 1 pcs',
        ])->assertCreated();
        $this->assertEquals(9, $prod2->fresh()->stock);

        $journalCountBeforeConflict = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $conflictSale->id)
            ->count();

        // Webhook full refund Midtrans Rp 100.000 tiba -> 50k + 100k > 100k -> ditahan needs_reconciliation!
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-CONFLICT-1',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'refund',
            'transaction_id' => 'TX-CONF-1',
            'payment_type' => 'qris',
            'refund_amount' => '100000.00',
            'signature_key' => $this->buildSignature('POS-CONFLICT-1', '200', '100000.00', $globalKey),
        ])->assertOk();

        $conflictSale->refresh();
        $this->assertSame('needs_reconciliation', $conflictSale->payment_status);
        $this->assertEquals(9, $prod2->fresh()->stock); // Tidak ada restock ganda
        $this->assertSame(
            $journalCountBeforeConflict,
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', Sale::class)
                ->where('journalable_id', $conflictSale->id)
                ->count()
        );
    }

    #[Test]
    public function midtrans_webhook_404_returns_422_check_status_rejects_amount_mismatch_and_iris_has_no_key_fallback(): void
    {
        Sanctum::actingAs($this->superadmin);
        $session = $this->openSession($this->superadmin);

        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 75000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 75000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-404-TEST',
        ]);

        // 1. Midtrans Status API 404 -> webhook balas 422 (bukan 503 retry storm)
        // 2. checkStatus() menolak gross_amount yang tidak cocok dengan final_amount (422)
        Http::fake([
            '*/v2/POS-404-TEST/status' => Http::sequence()
                ->push([
                    'status_code' => '404',
                    'status_message' => "Transaction doesn't exist.",
                ], 404)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-404-TEST',
                    'transaction_id' => 'TX-MISMATCH',
                    'transaction_status' => 'settlement',
                    'payment_type' => 'qris',
                    'gross_amount' => '1000.00', // Mismatch! Seharusnya 75000
                ], 200),
        ]);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-404-TEST',
            'status_code' => '200',
            'gross_amount' => '75000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-404',
            'payment_type' => 'qris',
            'signature_key' => $this->buildSignature('POS-404-TEST', '200', '75000.00', 'Mid-server-GLOBAL-W2'),
        ])->assertStatus(422);

        $this->getJson("/api/v1/sales/{$sale->id}/status")->assertStatus(422);
        $this->assertSame('pending', $sale->fresh()->payment_status);

        // 3. MidtransIrisService tidak boleh fallback ke midtrans_server_key
        config(['midtrans.iris_api_key' => '']);
        Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->where('key', 'midtrans_iris_api_key')
            ->delete();

        $iris = new MidtransIrisService();
        $apiKeyProp = new \ReflectionProperty(MidtransIrisService::class, 'apiKey');
        $this->assertSame('', $apiKeyProp->getValue($iris));

        $dummyPayout = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'amount' => 50000,
            'fee_amount' => 2500,
            'net_amount' => 47500,
            'bank_name' => 'BCA',
            'account_number' => '1234567890',
            'account_holder' => 'Owner Wave 2',
            'status' => 'pending',
            'payout_type' => 'platform_developer',
        ]);
        $irisRes = $iris->createPayout($dummyPayout);
        $this->assertTrue((bool) ($irisRes['is_demo'] ?? false));
    }

    #[Test]
    public function hundred_percent_voucher_on_qris_settles_immediately_without_calling_snap(): void
    {
        Sanctum::actingAs($this->superadmin);
        $this->openSession($this->superadmin, 100000);
        $prod = $this->createProduct('Produk Gratis Voucher', 50000, 20000, 10);

        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'FREE100',
            'type' => 'percent',
            'value' => 100,
            'is_active' => true,
        ]);

        // Pastikan tidak ada request HTTP ke Midtrans Snap
        Http::fake(function () {
            $this->fail('Midtrans Snap tidak boleh dipanggil untuk transaksi Rp 0 (diskon 100%).');
        });

        $res = $this->postJson('/api/v1/sales', [
            'payment_method_id' => $this->qrisMethod->id,
            'voucher_code' => 'FREE100',
            'details' => [
                ['product_id' => $prod->id, 'quantity' => 1],
            ],
        ])->assertCreated();

        $sale = Sale::withoutGlobalScopes()->findOrFail($res->json('data.id'));
        $this->assertSame('paid', $sale->payment_status);
        $this->assertEquals(0, (int) $sale->final_amount);
        $this->assertEquals(9, $prod->fresh()->stock);

        $entries = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->get();
        $this->assertGreaterThan(0, $entries->count());
        $this->assertEqualsWithDelta((float) $entries->sum('debit'), (float) $entries->sum('credit'), 0.01);
        // Tidak boleh ada baris jurnal bernilai 0
        $this->assertFalse($entries->contains(fn ($e) => (float) $e->debit == 0.0 && (float) $e->credit == 0.0));
    }

    #[Test]
    public function reports_developer_stats_and_chatbot_accuracy_are_consistent(): void
    {
        Sanctum::actingAs($this->superadmin);
        $session = $this->openSession($this->superadmin, 100000);

        // 1. Akun Aset non-kas (is_cash_account = false) tidak boleh masuk CashFlow
        $equipmentAcc = Account::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => '1201',
            'name' => 'Peralatan Toko',
            'type' => 'Aset',
            'is_cash_account' => false,
        ]);
        $cashAcc = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '1101')->firstOrFail();

        JournalEntry::create([
            'store_id' => $this->store->id,
            'account_id' => $equipmentAcc->id,
            'date' => now()->toDateString(),
            'debit' => 5000000,
            'credit' => 0,
            'description' => 'Beli Mesin Kopi',
            'journalable_type' => Account::class,
            'journalable_id' => $equipmentAcc->id,
        ]);
        JournalEntry::create([
            'store_id' => $this->store->id,
            'account_id' => $cashAcc->id,
            'date' => now()->toDateString(),
            'debit' => 250000,
            'credit' => 0,
            'description' => 'Masuk Kas',
            'journalable_type' => Account::class,
            'journalable_id' => $cashAcc->id,
        ]);

        $cf = $this->getJson('/api/v1/reports/cash-flow')->assertOk()->json();
        $cfAccountIds = collect($cf)->pluck('account_id')->unique()->all();
        $this->assertContains($cashAcc->id, $cfAccountIds);
        $this->assertNotContains($equipmentAcc->id, $cfAccountIds);

        // 2. Dashboard active_cashiers tidak menganggap metode non-cash bernama "Cashless Pay" sebagai uang tunai
        $cashlessMethod = PaymentMethod::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Cashless Pay',
            'type' => 'non-cash',
            'is_gateway' => false,
            'is_active' => true,
        ]);
        $prod = $this->createProduct('Kopi Susu', 50000, 15000, 20);
        $cashlessSaleRes = $this->postJson('/api/v1/sales', [
            'payment_method_id' => $cashlessMethod->id,
            'details' => [['product_id' => $prod->id, 'quantity' => 2]], // 100.000 non-cash
        ])->assertCreated();

        $dash = $this->getJson('/api/v1/dashboard')->assertOk()->json();
        $activeRow = collect($dash['active_cashiers'])->firstWhere('id', $session->id);
        $this->assertNotNull($activeRow);
        // Expected cash harus tetap opening_balance = 100.000 (BUKAN 200.000 karena "Cashless Pay"!)
        $this->assertEquals(100000.0, (float) $activeRow['expected_cash']);

        // 3. salesReport mengurangi manual SaleReturn dari summary.total_revenue
        $cashlessSaleId = $cashlessSaleRes->json('data.id');
        $this->postJson("/api/v1/sales/{$cashlessSaleId}/returns", [
            'details' => [['product_id' => $prod->id, 'quantity' => 1]], // retur 50.000
            'notes' => 'Retur sebagian',
        ])->assertCreated();

        $salesRep = $this->getJson('/api/v1/reports/sales')->assertOk()->json();
        $this->assertEquals(50000.0, (float) $salesRep['summary']['total_revenue']);

        // 4. ChatbotController tidak 500 saat ada Production, dan menolak Developer (403)
        Production::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'product_id' => $prod->id,
            'quantity_target' => 5,
            'total_cost' => 75000,
            'status' => 'completed',
        ]);
        config(['services.gemini.api_key' => null]);
        $this->postJson('/api/v1/chatbot', ['message' => 'Ringkasan hari ini'])->assertOk();

        // 5. DeveloperController::getPlatformStats mengecualikan store_custom dari komisi & memakai snapshot
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'paid',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-DEV-PLAT-1',
            'midtrans_transaction_id' => 'TX-PLAT-1',
            'mdr_fee_amount' => 700,
            'platform_fee_amount' => 300,
        ]);
        // Transaksi store_custom Rp 500.000 tidak boleh menyumbang komisi developer
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 500000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 500000,
            'payment_status' => 'paid',
            'gateway_type' => 'store_custom',
            'midtrans_order_id' => 'POS-DEV-CUST-1',
            'midtrans_transaction_id' => 'TX-CUST-1',
            'mdr_fee_amount' => 0,
            'platform_fee_amount' => 0,
        ]);
        // Transaksi platform_developer settled lalu full refunded -> fee platform Rp 600 tetap menjadi hak developer
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 200000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 200000,
            'payment_status' => 'refunded',
            'gateway_type' => 'platform_developer',
            'gateway_refunded_amount' => 200000,
            'midtrans_order_id' => 'POS-DEV-REF-1',
            'midtrans_transaction_id' => 'TX-REF-1',
            'mdr_fee_amount' => 1400,
            'platform_fee_amount' => 600,
        ]);

        // Ubah platform_fee_percent menjadi 5% -> snapshot 300 + 600 = 900 tidak boleh berubah!
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'platform_fee_percent'],
            ['value' => '5.0']
        );

        Sanctum::actingAs($this->developer);
        $this->postJson('/api/v1/chatbot', ['message' => 'Test dev'])->assertStatus(403);

        $devStats = $this->getJson('/api/v1/developer/platform-stats')->assertOk()->json();
        $this->assertEquals(900.0, (float) $devStats['total_qris_commission']);
    }

    #[Test]
    public function preflight_checks_wildcard_proxy_and_unconditional_cors_and_lock_timeout_splits_otp_vs_non_otp_user_routes(): void
    {
        // 1. Preflight gagal jika TRUSTED_PROXIES = '*'
        config([
            'app.debug' => false,
            'app.url' => 'http://pos.example.com',
            'mail.default' => 'smtp',
            'midtrans.server_key' => 'Mid-server-REAL-KEY-123',
            'cors.allowed_origins' => ['https://pos.example.com'],
            'trustedproxy.proxies' => '*',
        ]);
        $this->assertNotEquals(0, Artisan::call('app:preflight'));
        $this->assertStringContainsString('TRUSTED_PROXIES', Artisan::output());

        // 2. Preflight gagal jika CORS memuat localhost meski APP_URL http://
        config([
            'trustedproxy.proxies' => null,
            'cors.allowed_origins' => ['http://localhost:5173'],
        ]);
        $this->assertNotEquals(0, Artisan::call('app:preflight'));
        $this->assertStringContainsString('CORS_ALLOWED_ORIGINS', Artisan::output());

        // 3. LockTimeoutException: PUT /api/v1/users/{id}/* TANPA field otp -> 503; dengan otp -> 429; register-store/request-otp -> 429
        $nonOtpLockKey = 'wave2_test_non_otp_user_lock';
        $otpLockKey = 'wave2_test_otp_contact_lock';

        Route::middleware('api')->put('/api/v1/users/999999/lock-probe', function () use ($nonOtpLockKey) {
            Cache::lock($nonOtpLockKey, 30)->block(5, fn () => true);
            return response()->json(['ok' => true]);
        });
        Route::middleware('api')->post('/api/v1/users/request-contact-otp/lock-probe', function () use ($otpLockKey) {
            Cache::lock($otpLockKey, 30)->block(5, fn () => true);
            return response()->json(['ok' => true]);
        });

        $lock1 = Cache::lock($nonOtpLockKey, 60);
        $lock2 = Cache::lock($otpLockKey, 60);
        $this->assertTrue($lock1->get());
        $this->assertTrue($lock2->get());

        Carbon::setTestNow(Carbon::parse('2026-06-01 10:00:00'));
        Sleep::fake();
        Sleep::whenFakingSleep(function () {
            Carbon::setTestNow(now()->addSeconds(10));
        });

        try {
            // Non-OTP update user -> 503
            $this->putJson('/api/v1/users/999999/lock-probe', ['name' => 'Test'])->assertStatus(503);
            // Update user dengan OTP -> 429
            $this->putJson('/api/v1/users/999999/lock-probe', ['email' => 'new@example.com', 'otp' => '123456'])->assertStatus(429);
        } finally {
            $lock1->forceRelease();
            $lock2->forceRelease();
        }
    }
}
