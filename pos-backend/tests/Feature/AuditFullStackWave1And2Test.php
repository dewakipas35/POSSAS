<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Category;
use App\Models\ExpenseCategory;
use App\Models\JournalEntry;
use App\Models\Material;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\ProductPlanning;
use App\Models\ProductionPlanning;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\Setting;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\Supplier;
use App\Models\User;
use App\Models\Voucher;
use App\Services\MidtransService;
use App\Services\StoreInitializerService;
use Filament\Models\Contracts\FilamentUser;
use Filament\Panel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Mockery;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditFullStackWave1And2Test extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;
    protected User $kasirA;
    protected User $kasirB;
    protected User $developer;
    protected PaymentMethod $cashMethod;
    protected PaymentMethod $qrisMethod;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::create([
            'name' => 'Toko Wave Audit',
            'slug' => 'toko-wave-audit',
            'code' => 'WAV001',
            'status' => 'active',
            'tax_rate_percent' => 0,
            'payout_bank_name' => 'Bank BCA',
            'payout_account_number' => '1234567890',
            'payout_account_holder' => 'Owner Wave',
        ]);

        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'email' => 'owner.wave@example.com',
            'phone' => '628111111111',
        ]);
        $this->superadmin->assignRole('Superadmin');

        $this->kasirA = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasira',
            'email' => 'kasira.wave@example.com',
        ]);
        $this->kasirA->assignRole('Kasir');

        $this->kasirB = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasirb',
            'email' => 'kasirb.wave@example.com',
        ]);
        $this->kasirB->assignRole('Kasir');

        $this->developer = User::factory()->create([
            'store_id' => null,
            'email' => 'dev.wave@example.com',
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
    }

    private function account(string $code): Account
    {
        return Account::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('code', $code)
            ->firstOrFail();
    }

    #[Test]
    public function bc1_and_bh3_cancel_pending_payment_blocks_terminal_statuses_and_handles_gateway_failure(): void
    {
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Kopi Chargeback',
            'price' => 50000,
            'cost' => 20000,
            'stock' => 5,
        ]);

        $chargebackSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->kasirA->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'chargeback',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-CB-100',
        ]);

        SaleDetail::withoutGlobalScopes()->create([
            'sale_id' => $chargebackSale->id,
            'product_id' => $product->id,
            'quantity' => 1,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 50000,
        ]);

        StockMovement::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'stockable_type' => Product::class,
            'stockable_id' => $product->id,
            'movement_type' => 'OUT',
            'quantity' => 1,
            'sourceable_type' => Sale::class,
            'sourceable_id' => $chargebackSale->id,
            'notes' => 'Sold',
        ]);

        Sanctum::actingAs($this->superadmin);

        // B-C1: chargeback / refunded / partial_refund MUST be rejected 422 and NEVER restore stock
        $this->postJson("/api/v1/sales/{$chargebackSale->id}/cancel")
            ->assertStatus(422);
        $this->assertSame('chargeback', $chargebackSale->fresh()->payment_status);
        $this->assertSame(5, (int) $product->fresh()->stock);

        $chargebackSale->update(['payment_status' => 'refunded']);
        $this->postJson("/api/v1/sales/{$chargebackSale->id}/cancel")->assertStatus(422);

        $chargebackSale->update(['payment_status' => 'partial_refund']);
        $this->postJson("/api/v1/sales/{$chargebackSale->id}/cancel")->assertStatus(422);

        // B-H3: When Midtrans Cancel API fails (cancelled: false), return 503 and stay pending!
        $pendingSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->kasirA->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-PENDING-503',
        ]);

        $mockMidtrans = Mockery::mock(MidtransService::class);
        $mockMidtrans->shouldReceive('forSale')->once()->andReturnSelf();
        $mockMidtrans->shouldReceive('cancelTransaction')
            ->once()
            ->with('POS-PENDING-503')
            ->andReturn(['cancelled' => false, 'already_paid' => false]);
        $this->app->instance(MidtransService::class, $mockMidtrans);

        $this->postJson("/api/v1/sales/{$pendingSale->id}/cancel")
            ->assertStatus(503);
        $this->assertSame('pending', $pendingSale->fresh()->payment_status);
    }

    #[Test]
    public function bc2_purchase_return_rejects_fractional_quantity_on_integer_product_stock(): void
    {
        $supplier = Supplier::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Supplier Kopi',
        ]);
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Biji Kopi Kemasan',
            'price' => 150000,
            'cost' => 100000,
            'stock' => 0,
        ]);

        Sanctum::actingAs($this->superadmin);

        $poRes = $this->postJson('/api/v1/product-plannings', [
            'supplier_id' => $supplier->id,
            'details' => [
                ['item_type' => 'product', 'item_id' => $product->id, 'quantity' => 5, 'price_per_unit' => 100000],
            ],
        ])->assertCreated();

        $poId = $poRes->json('id');
        $this->postJson("/api/v1/product-plannings/{$poId}/receive")->assertOk();

        $detailId = ProductPlanning::withoutGlobalScopes()->findOrFail($poId)->details()->firstOrFail()->id;

        // Fractional return on Product MUST fail 422
        $this->postJson("/api/v1/product-plannings/{$poId}/returns", [
            'items' => [
                ['detail_id' => $detailId, 'quantity' => 0.4],
            ],
        ])->assertStatus(422);
        $this->assertSame(5, (int) $product->fresh()->stock);

        // Integer return on Product MUST succeed
        $this->postJson("/api/v1/product-plannings/{$poId}/returns", [
            'items' => [
                ['detail_id' => $detailId, 'quantity' => 2],
            ],
        ])->assertCreated();
        $this->assertSame(3, (int) $product->fresh()->stock);
    }

    #[Test]
    public function bc3_partial_chargeback_stays_paid_until_full_chargeback(): void
    {
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_server_key'],
            ['value' => 'SB-Mid-server-test-key']
        );

        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->kasirA->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'paid',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-PCB-1',
        ]);

        // Seed original sale journals so refund/chargeback reversal is permitted
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $this->account('1102')->id,
            'journalable_type' => Sale::class,
            'journalable_id' => $sale->id,
            'date' => now()->toDateString(),
            'debit' => 100000,
            'credit' => 0,
            'description' => 'Penjualan QRIS',
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $this->account('4101')->id,
            'journalable_type' => Sale::class,
            'journalable_id' => $sale->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 100000,
            'description' => 'Penjualan QRIS',
        ]);

        $makeSig = fn (string $orderId, string $code, string $gross) => hash('sha512', $orderId . $code . $gross . 'SB-Mid-server-test-key');

        // Mock Midtrans Status API for platform_developer verification
        Http::fake([
            '*/v2/POS-PCB-1/status' => Http::sequence()
                ->push([
                    'order_id' => 'POS-PCB-1',
                    'status_code' => '200',
                    'gross_amount' => '100000.00',
                    'transaction_status' => 'partial_chargeback',
                    'refund_amount' => '40000.00',
                ], 200)
                ->push([
                    'order_id' => 'POS-PCB-1',
                    'status_code' => '200',
                    'gross_amount' => '100000.00',
                    'transaction_status' => 'chargeback',
                    'refund_amount' => '100000.00',
                ], 200),
        ]);

        // Step 1: Partial chargeback Rp 40.000 -> stays 'paid' (not terminal 'chargeback'!)
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-PCB-1',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'partial_chargeback',
            'refund_amount' => '40000.00',
            'signature_key' => $makeSig('POS-PCB-1', '200', '100000.00'),
        ])->assertOk();

        $sale->refresh();
        $this->assertSame('paid', $sale->payment_status);
        $this->assertEquals(40000.0, (float) $sale->gateway_refunded_amount);

        // Step 2: Follow-up full chargeback Rp 100.000 -> transitions to terminal 'chargeback' & reverses remaining Rp 60.000
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-PCB-1',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'chargeback',
            'refund_amount' => '100000.00',
            'signature_key' => $makeSig('POS-PCB-1', '200', '100000.00'),
        ])->assertOk();

        $sale->refresh();
        $this->assertSame('chargeback', $sale->payment_status);
        $this->assertEquals(100000.0, (float) $sale->gateway_refunded_amount);
    }

    #[Test]
    public function bc4_superadmin_open_shift_cash_expense_links_session_and_prevents_double_deduction(): void
    {
        $cashAccount = $this->account('1101');
        $equityAccount = $this->account('3101');
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $cashAccount->id,
            'journalable_type' => Account::class,
            'journalable_id' => $cashAccount->id,
            'date' => now()->toDateString(),
            'debit' => 500000,
            'credit' => 0,
            'description' => 'Modal awal',
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $equityAccount->id,
            'journalable_type' => Account::class,
            'journalable_id' => $equityAccount->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 500000,
            'description' => 'Modal awal',
        ]);

        $expCat = ExpenseCategory::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Es Batu',
        ]);

        Sanctum::actingAs($this->superadmin);

        $sessionRes = $this->postJson('/api/v1/cashier-sessions/open', [
            'opening_balance' => 500000,
        ])->assertCreated();
        $sessionId = $sessionRes->json('data.id');

        $this->postJson('/api/v1/expenses', [
            'expense_category_id' => $expCat->id,
            'account_id' => $cashAccount->id,
            'amount' => 50000,
            'description' => 'Beli es batu shift superadmin',
        ])->assertCreated();

        $this->assertDatabaseHas('expenses', [
            'store_id' => $this->store->id,
            'cashier_session_id' => $sessionId,
            'amount' => 50000,
        ]);

        // Close shift with exact physical cash 450,000 -> difference MUST be 0 (no second 5102/1101 journal!)
        $closeRes = $this->postJson('/api/v1/cashier-sessions/close', [
            'closing_balance' => 450000,
        ])->assertOk();

        $this->assertEquals(450000.0, (float) $closeRes->json('data.expected_balance_in_cashier'));
        $this->assertEquals(0.0, (float) $closeRes->json('data.difference'));

        $expense5102Total = (float) JournalEntry::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('account_id', $this->account('5102')->id)
            ->sum('debit');
        $this->assertEquals(50000.0, $expense5102Total);
    }

    #[Test]
    public function bc5_bc6_bc7_bc8_security_guards_for_audit_trail_filament_developer_and_suspended_store(): void
    {
        // B-C6: FilamentUser contract & role check
        $this->assertInstanceOf(FilamentUser::class, $this->developer);
        $panel = Mockery::mock(Panel::class);
        $this->assertTrue($this->developer->canAccessPanel($panel));
        $this->assertFalse($this->superadmin->canAccessPanel($panel));
        $this->assertFalse($this->kasirA->canAccessPanel($panel));

        // B-C5: Non-developer without store_id fails closed 403 on audit-trail
        $orphanSuperadmin = User::factory()->create(['store_id' => null, 'email' => 'orphan.sa@example.com']);
        $orphanSuperadmin->assignRole('Superadmin');
        Sanctum::actingAs($orphanSuperadmin);
        $this->getJson('/api/v1/audit-trail')->assertStatus(403);

        // B-C7: Developer (store_id = null) blocked on store-only write/report endpoints
        Sanctum::actingAs($this->developer);
        $this->getJson('/api/v1/dashboard')->assertStatus(403);
        $this->getJson('/api/v1/reports/profit-loss')->assertStatus(403);
        $this->postJson('/api/v1/categories', ['name' => 'Orphan Cat'])->assertStatus(403);
        $this->postJson('/api/v1/product-plannings', ['supplier_id' => 1, 'details' => []])->assertStatus(403);
        $this->postJson('/api/v1/capital-deposits', ['account_id' => $this->account('1101')->id, 'amount' => 1000])->assertStatus(403);
        $this->postJson('/api/v1/settings', ['settings' => ['store_name' => 'Hack']])->assertStatus(403);

        // B-C8: Active token is immediately blocked (403) when store becomes suspended, while /logout still works (200)
        $this->app['auth']->forgetGuards();
        $token = $this->superadmin->createToken('active-session')->plainTextToken;
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/profile')
            ->assertOk()
            ->assertJsonPath('id', $this->superadmin->id);

        $this->store->update(['status' => 'suspended']);
        $this->app['auth']->forgetGuards();

        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/profile')
            ->assertStatus(403);

        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson('/api/v1/logout')
            ->assertOk();
    }

    #[Test]
    public function bc9_profit_allocation_tarik_bank_allows_negative_equity_when_covered_by_profit_and_rejects_1101(): void
    {
        $bank1102 = $this->account('1102');
        $cash1101 = $this->account('1101');
        $equity3101 = $this->account('3101');
        $rev4101 = $this->account('4101');

        // Bank 1102 = +1,000,000; Revenue 4101 = +1,000,000; Equity 3101 = -500,000 (balanced via Cash 1101 credit/seed)
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $bank1102->id,
            'journalable_type' => Account::class,
            'journalable_id' => $bank1102->id,
            'date' => now()->toDateString(),
            'debit' => 1000000,
            'credit' => 0,
            'description' => 'Seed bank',
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $rev4101->id,
            'journalable_type' => Account::class,
            'journalable_id' => $rev4101->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 1000000,
            'description' => 'Seed rev',
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $equity3101->id,
            'journalable_type' => Account::class,
            'journalable_id' => $equity3101->id,
            'date' => now()->toDateString(),
            'debit' => 500000,
            'credit' => 0,
            'description' => 'Prive sebelumnya',
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $cash1101->id,
            'journalable_type' => Account::class,
            'journalable_id' => $cash1101->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 500000,
            'description' => 'Prive sebelumnya',
        ]);

        Sanctum::actingAs($this->superadmin);

        // tarik_bank using Kas 1101 MUST fail 422
        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tarik_bank',
            'account_id' => $cash1101->id,
            'amount' => 100000,
        ])->assertStatus(422);

        // tarik_bank Rp 400,000 from Bank 1102 (100% covered by retained earnings Rp 1,000,000, $fromEquity = 0) MUST succeed!
        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tarik_bank',
            'account_id' => $bank1102->id,
            'amount' => 400000,
            'description' => 'Potongan bonus tim',
        ])->assertOk();

        // B-M6: description containing "Potongan" must still appear in /profits/history!
        $history = $this->getJson('/api/v1/profits/history')->assertOk()->json();
        $this->assertNotEmpty($history);
        $this->assertStringContainsString('Potongan bonus tim', $history[0]['description']);
    }

    #[Test]
    public function bh1_and_bh2_soft_deleted_product_does_not_crash_sales_and_concurrent_sessions_do_not_double_count_returns(): void
    {
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Roti Bakar Spesial',
            'price' => 100000,
            'cost' => 40000,
            'stock' => 10,
        ]);

        // Seed modal awal Kas Fisik 1101 (Rp 500.000) untuk 2 shift paralel (300k + 200k)
        $kas1101 = $this->account('1101');
        $eq3101 = $this->account('3101');
        JournalEntry::withoutGlobalScopes()->create(['store_id' => $this->store->id, 'account_id' => $kas1101->id, 'journalable_type' => Account::class, 'journalable_id' => $kas1101->id, 'date' => now()->toDateString(), 'debit' => 500000, 'credit' => 0, 'description' => 'Seed kas 2 shift']);
        JournalEntry::withoutGlobalScopes()->create(['store_id' => $this->store->id, 'account_id' => $eq3101->id, 'journalable_type' => Account::class, 'journalable_id' => $eq3101->id, 'date' => now()->toDateString(), 'debit' => 0, 'credit' => 500000, 'description' => 'Seed kas 2 shift']);

        // Open Session 1 (Kasir A) and Session 2 (Kasir B) concurrently
        Sanctum::actingAs($this->kasirA);
        $sessA = $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 300000])->assertCreated()->json('session.id');

        Sanctum::actingAs($this->kasirB);
        $sessB = $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 200000])->assertCreated()->json('session.id');

        // Kasir B makes a Rp 100,000 cash sale
        $saleRes = $this->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ])->assertCreated();
        $saleId = $saleRes->json('data.id');

        // Soft-delete product BEFORE listing sales & processing return (B-H1)
        $product->delete();

        Sanctum::actingAs($this->superadmin);
        $this->getJson('/api/v1/sales')->assertOk();
        $this->getJson("/api/v1/sales/{$saleId}")
            ->assertOk()
            ->assertJsonPath('data.details.0.product_name', 'Roti Bakar Spesial');

        // Kasir A processes cash return for Kasir B's sale (B-H2 + B-H1 return response)
        Sanctum::actingAs($this->kasirA);
        $this->postJson("/api/v1/sales/{$saleId}/returns", [
            'reason' => 'Salah pesan',
            'details' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ])->assertCreated()
            ->assertJsonPath('data.details.0.product_name', 'Roti Bakar Spesial');

        // Kasir A expected_cash = 300,000 - 100,000 = 200,000
        $curA = $this->getJson('/api/v1/cashier-sessions/current')->assertOk();
        $this->assertEquals(200000.0, (float) $curA->json('data.expected_cash'));

        // Kasir B expected_cash MUST stay 200,000 + 100,000 = 300,000 (NOT reduced to 200,000!)
        Sanctum::actingAs($this->kasirB);
        $curB = $this->getJson('/api/v1/cashier-sessions/current')->assertOk();
        $this->assertEquals(300000.0, (float) $curB->json('data.expected_cash'));
    }

    #[Test]
    public function bh5_bh6_bh7_bh8_bh10_bh11_bh12_bh13_bh14_bh16_bh17_fh9_fh10_validations_and_anti_500(): void
    {
        $cash1101 = $this->account('1101');
        $equity3101 = $this->account('3101');
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $cash1101->id,
            'journalable_type' => Account::class,
            'journalable_id' => $cash1101->id,
            'date' => now()->toDateString(),
            'debit' => 500000,
            'credit' => 0,
            'description' => 'Seed kas',
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $equity3101->id,
            'journalable_type' => Account::class,
            'journalable_id' => $equity3101->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 500000,
            'description' => 'Seed modal',
        ]);

        // B-H8: Array payloads must NEVER return 500
        $this->postJson('/api/v1/login', ['email' => ['a@b.com'], 'password' => 'secret'])->assertStatus(422);
        $this->postJson('/api/v1/register-store/check-availability', ['email' => 'x@y.com', 'phone' => ['08123456789']])->assertStatus(422);

        Sanctum::actingAs($this->superadmin);

        // B-H7: Non-existent resource methods must NOT return 500
        $this->getJson('/api/v1/expenses/1')->assertStatus(405);
        $this->getJson('/api/v1/payment-methods/1')->assertStatus(405);

        // B-H8 & B-H10: Array query params & ISO dates never 500
        $this->getJson('/api/v1/expenses?search[]=foo')->assertStatus(422);
        $this->getJson('/api/v1/product-plannings?start_date[]=foo')->assertStatus(422);
        $this->getJson('/api/v1/reports/sales?start_date=2026-12-14T00:00:00Z&end_date=2026-12-14T23:59:59Z')->assertOk();
        $this->postJson('/api/v1/settings', ['settings' => ['midtrans_is_production' => ['true']]])->assertStatus(422);

        // B-H5: CapitalDeposit type='tarik' with positive amount MUST execute withdrawal (never injection!), and sub-cent rejected
        $this->postJson('/api/v1/capital-deposits', [
            'account_id' => $cash1101->id,
            'type' => 'tarik',
            'amount' => 50000,
            'description' => 'Prive positif',
        ])->assertCreated();
        $this->assertEquals(450000.0, (float) $cash1101->fresh()->balance);
        $this->assertEquals(450000.0, (float) $equity3101->fresh()->balance);

        $this->postJson('/api/v1/capital-deposits', [
            'account_id' => $cash1101->id,
            'type' => 'suntik',
            'amount' => -10000,
        ])->assertStatus(422);

        $this->postJson('/api/v1/capital-deposits', [
            'account_id' => $cash1101->id,
            'type' => 'suntik',
            'amount' => 0.001,
        ])->assertStatus(422);

        // B-H6: Production into soft-deleted product rejected 422
        $mat = Material::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Gula',
            'unit' => 'kg',
            'stock' => 10,
            'cost' => 15000,
        ]);
        $prodTarget = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Sirup Gula',
            'price' => 30000,
            'cost' => 15000,
            'stock' => 0,
        ]);
        $prodPlanRes = $this->postJson('/api/v1/production-plannings', [
            'product_id' => $prodTarget->id,
            'quantity_target' => 2,
            'materials' => [
                ['material_id' => $mat->id, 'quantity_used' => 1],
            ],
        ])->assertCreated();
        $prodTarget->delete();
        $this->postJson('/api/v1/production-plannings/' . $prodPlanRes->json('id') . '/complete')->assertStatus(422);

        // B-H13: UpdateExpenseCategoryRequest body shadowing cannot bypass unique
        $ec1 = ExpenseCategory::withoutGlobalScopes()->create(['store_id' => $this->store->id, 'name' => 'Listrik']);
        $ec2 = ExpenseCategory::withoutGlobalScopes()->create(['store_id' => $this->store->id, 'name' => 'Air']);
        $this->putJson("/api/v1/expense-categories/{$ec1->id}", [
            'name' => 'Air',
            'expense_category' => $ec2->id,
        ])->assertStatus(422);

        // B-H14 & F-H9: Voucher used_count returned & renaming code after use blocked
        $voucherRes = $this->postJson('/api/v1/vouchers', [
            'code' => 'HEMAT10',
            'type' => 'fixed',
            'value' => 10000,
            'max_uses' => 5,
            'valid_from' => now()->toDateString(),
            'valid_to' => now()->toDateString(),
        ])->assertCreated();
        $voucherId = $voucherRes->json('data.id');

        // Date-only valid_to must remain valid today
        $this->getJson('/api/v1/vouchers/check/HEMAT10')->assertOk();

        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->kasirA->id,
            'payment_method_id' => $this->cashMethod->id,
            'voucher_code' => 'HEMAT10',
            'total_amount' => 50000,
            'discount_amount' => 10000,
            'final_amount' => 40000,
            'payment_status' => 'paid',
        ]);

        $this->getJson('/api/v1/vouchers')
            ->assertOk()
            ->assertJsonPath('data.0.used_count', 1);

        $this->putJson("/api/v1/vouchers/{$voucherId}", [
            'code' => 'HEMAT10_BARU',
        ])->assertStatus(422);

        // F-H10: TaxPaymentController::index returns extracted reference_no
        $tax2102 = $this->account('2102');
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'account_id' => $tax2102->id,
            'journalable_type' => Account::class,
            'journalable_id' => $tax2102->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 100000,
            'description' => 'Seed PPN',
        ]);
        $this->postJson('/api/v1/tax-payments', [
            'amount' => 25000,
            'account_id' => $cash1101->id,
            'date' => now()->toDateString(),
            'reference_no' => 'NTPN-998877',
            'notes' => 'Setor bulan ini',
        ])->assertOk();

        $this->getJson('/api/v1/tax-payments')
            ->assertOk()
            ->assertJsonPath('history.0.reference_no', 'NTPN-998877');

        // B-H12: PaymentController::payPurchase rejects partial amount mismatch
        $sup = Supplier::withoutGlobalScopes()->create(['store_id' => $this->store->id, 'name' => 'Sup Partial']);
        $po = ProductPlanning::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'supplier_id' => $sup->id,
            'user_id' => $this->superadmin->id,
            'planning_number' => 'PO-PART-1',
            'status' => 'completed',
            'payment_status' => 'unpaid',
            'total_amount' => 100000,
        ]);
        $this->postJson("/api/v1/payments/purchase/{$po->id}", [
            'account_id' => $cash1101->id,
            'amount' => 50000,
        ])->assertStatus(422);

        // B-H17: Chatbot validates history & handles history: null cleanly
        $this->postJson('/api/v1/chatbot', [
            'message' => 'Halo',
            'history' => [['role' => 'invalid_role', 'text' => 'hi']],
        ])->assertStatus(422);

        // B-H16: DeveloperController validates app_logo & actually clears fields on empty string
        Sanctum::actingAs($this->developer);
        $this->postJson('/api/v1/developer/settings', [
            'app_logo' => 'javascript:alert(1)',
        ])->assertStatus(422);
        $this->postJson('/api/v1/developer/settings', [
            'platform_min_payout' => 10000,
            'platform_payout_fee' => 15000,
        ])->assertStatus(422);

        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'app_logo'],
            ['value' => 'https://example.com/logo.png']
        );
        $this->postJson('/api/v1/developer/settings', [
            'app_logo' => '',
        ])->assertOk();
        $this->assertSame('', Setting::withoutGlobalScopes()->whereNull('store_id')->where('key', 'app_logo')->value('value'));

        $this->putJson("/api/v1/developer/stores/{$this->store->id}", [
            'store_address' => '',
            'payout_bank_name' => '',
            'payout_account_number' => '',
            'payout_account_holder' => '',
        ])->assertOk();
        $this->store->refresh();
        $this->assertNull($this->store->address);
        $this->assertNull($this->store->payout_bank_name);

        // B-M2: AppPreflightCommand respects DB global sandbox key over .env live key
        config([
            'app.env' => 'production',
            'app.debug' => false,
            'midtrans.is_production' => true,
            'midtrans.server_key' => 'Mid-server-LiveKeyFromEnv123456',
            'midtrans.iris_api_key' => 'IRIS-LiveKeyFromEnv123456',
        ]);
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_server_key'],
            ['value' => 'SB-Mid-server-SandboxInDb']
        );
        $exitCode = Artisan::call('app:preflight');
        $this->assertNotSame(0, $exitCode);
    }
}
