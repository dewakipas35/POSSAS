<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\PayoutRequest;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\SaleReturn;
use App\Models\Setting;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class ComprehensiveAuditHardeningTest extends TestCase
{
    use RefreshDatabase;

    protected Store $storeA;
    protected User $superadminA;
    protected User $cashierA;
    protected User $developer;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->storeA = Store::first() ?? Store::create([
            'name' => 'Toko Audit',
            'slug' => 'toko-audit',
            'code' => 'AUDIT01',
            'status' => 'active',
        ]);
        $this->storeA->update([
            'name' => 'Toko Audit',
            'code' => 'AUDIT01',
        ]);

        app(StoreInitializerService::class)->initializeStore($this->storeA);

        $this->superadminA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'owner_audit',
            'email' => 'owner.audit@example.com',
            'password' => Hash::make('OwnerPass123!'),
        ]);
        $this->superadminA->assignRole('Superadmin');

        $this->cashierA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'kasir_audit',
            'email' => 'kasir.audit@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashierA->assignRole('Kasir');

        $this->developer = User::factory()->create([
            'store_id' => null,
            'username' => 'dev_audit',
            'email' => 'dev.audit@example.com',
            'password' => Hash::make('DevMaster123!'),
        ]);
        $this->developer->assignRole('Developer');
    }

    #[Test]
    public function user_email_can_be_cleared_to_null_developer_edits_superadmin_without_otp_and_user_resource_returns_store(): void
    {
        // 1. Kasir diubah dengan mengosongkan email -> harus 200 & tersimpan NULL (tidak 500)
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/users/{$this->cashierA->id}", [
                'name' => 'Kasir Tanpa Email',
                'username' => 'kasir_audit',
                'email' => '',
                'phone' => '',
                'roles' => ['Kasir'],
            ])
            ->assertOk()
            ->assertJsonPath('data.store_id', $this->storeA->id)
            ->assertJsonPath('data.store.id', $this->storeA->id)
            ->assertJsonPath('data.store.code', 'AUDIT01');

        $this->cashierA->refresh();
        $this->assertNull($this->cashierA->email);

        // Kasir tidak berwenang meminta OTP perubahan kontak (403 Forbidden)
        $this->actingAs($this->cashierA, 'sanctum')
            ->postJson('/api/v1/users/request-contact-otp')
            ->assertStatus(403);

        // Request contact OTP pada Superadmin tanpa email & tanpa phone harus return 422 (bukan TypeError 500)
        $contactlessSuperadmin = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'owner_no_contact',
            'email' => null,
            'phone' => null,
        ]);
        $contactlessSuperadmin->assignRole('Superadmin');

        $this->actingAs($contactlessSuperadmin, 'sanctum')
            ->postJson('/api/v1/users/request-contact-otp')
            ->assertStatus(422);

        // 2. Buat token Sanctum lama milik Superadmin Toko A
        $this->superadminA->createToken('old-device-token');
        $this->assertEquals(1, $this->superadminA->tokens()->count());

        // Developer mengedit password & email Superadmin toko lain TANPA current_password & TANPA OTP
        $this->actingAs($this->developer, 'sanctum')
            ->putJson("/api/v1/users/{$this->superadminA->id}", [
                'name' => 'Owner Updated By Dev',
                'username' => 'owner_audit',
                'email' => 'owner.new@example.com',
                'password' => 'NewStrongPass99',
                'store_id' => $this->storeA->id,
                'roles' => ['Superadmin'],
            ])
            ->assertOk()
            ->assertJsonPath('data.email', 'owner.new@example.com')
            ->assertJsonPath('data.store_id', $this->storeA->id)
            ->assertJsonPath('data.store.name', 'Toko Audit');

        $this->superadminA->refresh();
        $this->assertTrue(Hash::check('NewStrongPass99', $this->superadminA->password));
        // Seluruh token Sanctum lama milik Superadmin wajib dicabut saat password diubah
        $this->assertEquals(0, $this->superadminA->tokens()->count());
    }

    #[Test]
    public function renaming_cash_payment_method_to_qris_tunai_neither_inflates_payout_nor_triggers_midtrans(): void
    {
        $cashMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->where('system_code', PaymentMethod::SYSTEM_CODE_CASH)
            ->firstOrFail();

        $this->assertTrue($cashMethod->isCash());
        $this->assertFalse($cashMethod->isGateway());
        $this->assertTrue($cashMethod->isSystem());

        // Tidak boleh mengubah type metode sistem menjadi non-cash
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/payment-methods/{$cashMethod->id}", [
                'name' => 'QRIS Tunai',
                'type' => 'non-cash',
                'is_active' => true,
            ])
            ->assertStatus(422);

        // Rename nama saja tetap diizinkan, namun type & is_gateway tidak berubah
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/payment-methods/{$cashMethod->id}", [
                'name' => 'QRIS Tunai',
                'type' => 'cash',
                'is_active' => true,
            ])
            ->assertOk();

        $cashMethod->refresh();
        $this->assertSame('QRIS Tunai', $cashMethod->name);
        $this->assertTrue($cashMethod->isCash());
        $this->assertFalse($cashMethod->isGateway());

        // Buka sesi kasir dan lakukan penjualan memakai metode "QRIS Tunai"
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Kopi Susu',
            'price' => 25000,
            'cost' => 10000,
            'stock' => 20,
        ]);

        CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'opening_balance' => 100000,
            'status' => 'open',
            'opened_at' => now(),
        ]);

        $saleResp = $this->actingAs($this->cashierA, 'sanctum')
            ->postJson('/api/v1/sales', [
                'payment_method_id' => $cashMethod->id,
                'details' => [
                    ['product_id' => $product->id, 'quantity' => 2],
                ],
            ])
            ->assertStatus(201);

        $saleId = $saleResp->json('data.id');
        $sale = Sale::withoutGlobalScopes()->findOrFail($saleId);

        // Harus langsung lunas (bukan pending Midtrans) dan tanpa midtrans_transaction_id
        $this->assertSame('paid', $sale->payment_status);
        $this->assertNull($sale->midtrans_order_id);
        $this->assertNull($sale->midtrans_transaction_id);

        // Cek PayoutController::getSummary -> saldo QRIS tidak boleh menggelembung
        $summaryResp = $this->actingAs($this->superadminA, 'sanctum')
            ->getJson('/api/v1/payouts/summary')
            ->assertOk();

        $this->assertEquals(0.0, (float) $summaryResp->json('total_qris_sales'));
        $this->assertEquals(0.0, (float) $summaryResp->json('available_balance'));
    }

    #[Test]
    public function midtrans_webhook_validates_gross_amount_flags_late_settlement_and_records_exact_oversold_deduction(): void
    {
        $serverKey = 'SB-Mid-server-audit-key-12345';
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_server_key'],
            ['value' => $serverKey]
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_is_production'],
            ['value' => 'false']
        );

        $qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->where('system_code', PaymentMethod::SYSTEM_CODE_QRIS_MIDTRANS)
            ->firstOrFail();

        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Matcha Latte',
            'price' => 20000,
            'cost' => 8000,
            'stock' => 2, // Sengaja lebih kecil dari qty pesanan (5) untuk uji oversold
        ]);

        // --- Kasus A: gross_amount tidak cocok dengan final_amount -> ditolak 422 ---
        $saleMismatch = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 100000,
            'tax_amount' => 0,
            'discount_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-MISMATCH-001',
        ]);
        $mismatchSig = hash('sha512', 'POS-MISMATCH-001' . '200' . '50000.00' . $serverKey);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-MISMATCH-001',
            'status_code' => '200',
            'gross_amount' => '50000.00',
            'signature_key' => $mismatchSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-MISMATCH-1',
            'payment_type' => 'qris',
        ])->assertStatus(422);

        $this->assertSame('pending', $saleMismatch->fresh()->payment_status);

        // --- Kasus B: Late settlement pada transaksi yang sudah cancelled -> needs_reconciliation ---
        $saleCancelled = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 40000,
            'tax_amount' => 0,
            'discount_amount' => 0,
            'final_amount' => 40000,
            'payment_status' => 'cancelled',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-CANCELLED-002',
        ]);
        SaleDetail::create([
            'sale_id' => $saleCancelled->id,
            'product_id' => $product->id,
            'quantity' => 2,
            'price_per_unit' => 20000,
            'subtotal' => 40000,
            'cost_per_unit' => 8000,
        ]);
        $cancelledSig = hash('sha512', 'POS-CANCELLED-002' . '200' . '40000.00' . $serverKey);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-CANCELLED-002',
            'status_code' => '200',
            'gross_amount' => '40000.00',
            'signature_key' => $cancelledSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-LATE-2',
            'payment_type' => 'qris',
        ])->assertOk();

        $this->assertSame('needs_reconciliation', $saleCancelled->fresh()->payment_status);
        $this->assertEquals(2, (int) $product->fresh()->stock); // Stok tidak diam-diam dipotong

        // --- Kasus C: Settlement valid saat stok oversold (stok=2, qty=5) ---
        $saleOversold = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 100000,
            'tax_amount' => 0,
            'discount_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-OVERSOLD-003',
        ]);
        SaleDetail::create([
            'sale_id' => $saleOversold->id,
            'product_id' => $product->id,
            'quantity' => 5,
            'price_per_unit' => 20000,
            'subtotal' => 100000,
            'cost_per_unit' => 8000,
        ]);
        $oversoldSig = hash('sha512', 'POS-OVERSOLD-003' . '200' . '100000.00' . $serverKey);

        Http::fake([
            'https://api.sandbox.midtrans.com/v2/POS-OVERSOLD-003/status' => Http::response([
                'status_code' => '200',
                'order_id' => 'POS-OVERSOLD-003',
                'gross_amount' => '100000.00',
                'transaction_status' => 'settlement',
                'transaction_id' => 'TRX-OVERSOLD-3',
                'payment_type' => 'qris',
            ], 200),
        ]);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-OVERSOLD-003',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'signature_key' => $oversoldSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-OVERSOLD-3',
            'payment_type' => 'qris',
        ])->assertOk();

        $this->assertSame('paid', $saleOversold->fresh()->payment_status);
        $this->assertEquals(0, (int) $product->fresh()->stock);

        $movement = StockMovement::withoutGlobalScopes()
            ->where('sourceable_type', Sale::class)
            ->where('sourceable_id', $saleOversold->id)
            ->where('movement_type', 'OUT')
            ->firstOrFail();

        // Jumlah di StockMovement harus sama persis dengan yang benar-benar terpotong (2), dan mencatat oversold_qty=3
        $this->assertEquals(2, (int) $movement->quantity);
        $this->assertStringContainsString('oversold_qty=3', (string) $movement->notes);
    }

    #[Test]
    public function reset_store_deletes_expenses_before_cashier_sessions_and_preserves_payout_requests(): void
    {
        $session = CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'opening_balance' => 50000,
            'status' => 'closed',
            'opened_at' => now()->subHours(2),
            'closed_at' => now()->subHour(),
        ]);

        $category = ExpenseCategory::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->firstOrFail();

        $kasAccount = Account::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->where('code', '1101')
            ->firstOrFail();

        Expense::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'cashier_session_id' => $session->id,
            'expense_category_id' => $category->id,
            'account_id' => $kasAccount->id,
            'amount' => 15000,
            'description' => 'Beli es batu',
        ]);

        // Payout pending -> reset wajib ditolak 422
        $pendingPayout = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->superadminA->id,
            'amount' => 100000,
            'fee_amount' => 2500,
            'net_amount' => 97500,
            'bank_name' => 'BCA',
            'account_number' => '1234567890',
            'account_holder' => 'Owner Audit',
            'status' => 'pending',
            'payout_type' => PayoutRequest::TYPE_PLATFORM_DEVELOPER,
        ]);

        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/settings/reset-store', [
                'mode' => 'transactions_only',
                'current_password' => 'OwnerPass123!',
            ])
            ->assertStatus(422);

        // Selesaikan payout tersebut -> reset kini harus sukses 200 tanpa error FK dan payout tetap utuh
        $pendingPayout->update(['status' => 'completed', 'processed_at' => now()]);

        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/settings/reset-store', [
                'mode' => 'transactions_only',
                'current_password' => 'OwnerPass123!',
            ])
            ->assertOk();

        $this->assertEquals(0, Expense::withoutGlobalScopes()->where('store_id', $this->storeA->id)->count());
        $this->assertEquals(0, CashierSession::withoutGlobalScopes()->where('store_id', $this->storeA->id)->count());
        $this->assertEquals(1, PayoutRequest::withoutGlobalScopes()->where('id', $pendingPayout->id)->count());
    }

    #[Test]
    public function cashier_session_open_and_close_enforces_cash_type_consistency_and_rounding_tolerance(): void
    {
        $cashMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->where('system_code', PaymentMethod::SYSTEM_CODE_CASH)
            ->firstOrFail();

        $qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->where('system_code', PaymentMethod::SYSTEM_CODE_QRIS_MIDTRANS)
            ->firstOrFail();

        $kas1101 = Account::withoutGlobalScopes()->where('store_id', $this->storeA->id)->where('code', '1101')->firstOrFail();
        $eq3101 = Account::withoutGlobalScopes()->where('store_id', $this->storeA->id)->where('code', '3101')->firstOrFail();
        JournalEntry::withoutGlobalScopes()->create(['store_id' => $this->storeA->id, 'account_id' => $kas1101->id, 'journalable_type' => Account::class, 'journalable_id' => $kas1101->id, 'date' => now()->toDateString(), 'debit' => 200000, 'credit' => 0, 'description' => 'Seed kas laci']);
        JournalEntry::withoutGlobalScopes()->create(['store_id' => $this->storeA->id, 'account_id' => $eq3101->id, 'journalable_type' => Account::class, 'journalable_id' => $eq3101->id, 'date' => now()->toDateString(), 'debit' => 0, 'credit' => 200000, 'description' => 'Seed kas laci']);

        // Buka sesi kasir pertama -> 201
        $openResp = $this->actingAs($this->cashierA, 'sanctum')
            ->postJson('/api/v1/cashier-sessions/open', [
                'opening_balance' => 100000,
            ])
            ->assertStatus(201);

        $sessionId = $openResp->json('data.id') ?? $openResp->json('id');
        $this->assertNotNull($sessionId);

        // Buka sesi kedua saat masih aktif -> ditolak 409 Conflict
        $this->actingAs($this->cashierA, 'sanctum')
            ->postJson('/api/v1/cashier-sessions/open', [
                'opening_balance' => 50000,
            ])
            ->assertStatus(409);

        // Transaksi tunai 50.000 + transaksi QRIS 75.000
        $cashSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'cashier_session_id' => $sessionId,
            'payment_method_id' => $cashMethod->id,
            'total_amount' => 50000,
            'tax_amount' => 0,
            'discount_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'paid',
        ]);

        $qrisSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'cashier_session_id' => $sessionId,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 75000,
            'tax_amount' => 0,
            'discount_amount' => 0,
            'final_amount' => 75000,
            'payment_status' => 'paid',
        ]);

        // Retur tunai 10.000 & retur QRIS 20.000 (hanya retur tunai yang boleh mengurangi expected_cash)
        SaleReturn::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'sale_id' => $cashSale->id,
            'user_id' => $this->cashierA->id,
            'total_refund_amount' => 10000,
            'notes' => 'Retur tunai',
        ]);
        SaleReturn::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'sale_id' => $qrisSale->id,
            'user_id' => $this->cashierA->id,
            'total_refund_amount' => 20000,
            'notes' => 'Retur QRIS',
        ]);

        // Expected cash = 100.000 + 50.000 - 10.000 = 140.000
        // Tutup sesi dengan selisih floating-point di bawah 0.01 (140000.004) -> tidak boleh posting jurnal selisih Rp 0,00
        $this->actingAs($this->cashierA, 'sanctum')
            ->postJson('/api/v1/cashier-sessions/close', [
                'closing_balance' => 140000.004,
            ])
            ->assertOk();

        $varianceJournals = JournalEntry::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->where('journalable_type', CashierSession::class)
            ->where('journalable_id', $sessionId)
            ->count();

        $this->assertEquals(0, $varianceJournals);

        // Pastikan Developer ditolak mengakses route operasional kasir (403)
        $this->actingAs($this->developer, 'sanctum')
            ->getJson('/api/v1/cashier-sessions/current')
            ->assertStatus(403);
    }
}
