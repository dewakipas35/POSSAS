<?php

namespace Tests\Feature\Api;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\User;
use App\Models\Voucher;
use App\Services\StoreInitializerService;
use Carbon\Carbon;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class SaleTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $cashier;
    protected Product $product;
    protected Product $secondProduct;
    protected CashierSession $session;
    protected PaymentMethod $cashMethod;
    protected PaymentMethod $gatewayMethod;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(Carbon::parse('2026-06-15 10:00:00', 'Asia/Jakarta'));

        $this->seed(RoleSeeder::class);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko SaleTest',
            'slug' => 'toko-saletest',
            'code' => 'SALE01',
            'status' => 'active',
            'tax_rate_percent' => 11.00,
        ]);
        $this->store->update([
            'name' => 'Toko SaleTest',
            'code' => 'SALE01',
            'tax_rate_percent' => 11.00,
        ]);

        // Gunakan StoreInitializerService yang sama dengan test lain (ComprehensiveAuditHardeningTest)
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->cashMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('system_code', PaymentMethod::SYSTEM_CODE_CASH)
            ->firstOrFail();

        $this->gatewayMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('system_code', PaymentMethod::SYSTEM_CODE_QRIS_MIDTRANS)
            ->firstOrFail();

        $this->product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Kopi Hitam',
            'price' => 20000,
            'cost' => 8000,
            'stock' => 10,
        ]);

        $this->secondProduct = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Roti Bakar',
            'price' => 15000,
            'cost' => 6000,
            'stock' => 10,
        ]);

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_saletest',
            'email' => 'kasir.saletest@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');

        $this->session = CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'opening_balance' => 500000,
            'status' => 'open',
            'opened_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    #[Test]
    public function cashier_can_create_sale_if_stock_is_sufficient(): void
    {
        // Jual 2 item berbeda (3x Kopi Hitam + 2x Roti Bakar = 60.000 + 30.000 = 90.000)
        $saleData = [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 3],
                ['product_id' => $this->secondProduct->id, 'quantity' => 2],
            ],
        ];

        $response = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', $saleData);

        $response->assertCreated()
            ->assertJsonPath('data.payment_status', 'paid');

        $saleId = $response->json('data.id');
        $sale = Sale::withoutGlobalScopes()->findOrFail($saleId);

        // Verifikasi record sales
        $this->assertDatabaseHas('sales', [
            'id' => $sale->id,
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'cashier_session_id' => $this->session->id,
            'payment_method_id' => $this->cashMethod->id,
            'payment_status' => 'paid',
            'total_amount' => 90000,
            'discount_amount' => 0,
            'final_amount' => 90000,
        ]);

        // Verifikasi sale_details untuk setiap item
        $this->assertDatabaseHas('sale_details', [
            'sale_id' => $sale->id,
            'product_id' => $this->product->id,
            'quantity' => 3,
            'price_per_unit' => 20000,
            'cost_per_unit' => 8000,
            'subtotal' => 60000,
        ]);
        $this->assertDatabaseHas('sale_details', [
            'sale_id' => $sale->id,
            'product_id' => $this->secondProduct->id,
            'quantity' => 2,
            'price_per_unit' => 15000,
            'cost_per_unit' => 6000,
            'subtotal' => 30000,
        ]);

        // Verifikasi stok produk berkurang tepat
        $this->assertEquals(7, (int) $this->product->fresh()->stock);
        $this->assertEquals(8, (int) $this->secondProduct->fresh()->stock);

        // Verifikasi tepat 1 StockMovement OUT per item
        $movements = StockMovement::withoutGlobalScopes()
            ->where('sourceable_type', Sale::class)
            ->where('sourceable_id', $sale->id)
            ->where('movement_type', 'OUT')
            ->get();
        $this->assertCount(2, $movements);
        $this->assertEquals(3, (int) $movements->firstWhere('stockable_id', $this->product->id)->quantity);
        $this->assertEquals(2, (int) $movements->firstWhere('stockable_id', $this->secondProduct->id)->quantity);

        // Verifikasi jurnal ke akun kas 1101 dan keseimbangan total debit === kredit
        $cashAccount = Account::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('code', '1101')
            ->firstOrFail();

        $journals = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->get();
        $this->assertTrue($journals->isNotEmpty());

        $cashDebit = (float) $journals->where('account_id', $cashAccount->id)->sum('debit');
        $totalDebit = round((float) $journals->sum('debit'), 2);
        $totalCredit = round((float) $journals->sum('credit'), 2);

        $this->assertEquals(90000.0, $cashDebit);
        $this->assertEquals($totalDebit, $totalCredit);
    }

    #[Test]
    public function cannot_create_sale_if_stock_is_insufficient(): void
    {
        $saleData = [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 15],
            ],
        ];

        $response = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', $saleData);

        $response->assertStatus(422);
        $this->assertStringContainsString('tidak cukup', strtolower((string) $response->json('message')));
        $this->assertEquals(10, (int) $this->product->fresh()->stock);
        $this->assertDatabaseCount('sales', 0);
        $this->assertDatabaseCount('sale_details', 0);
        $this->assertDatabaseCount('stock_movements', 0);
        $this->assertDatabaseCount('journal_entries', 0);
    }

    #[Test]
    public function cashier_without_open_session_cannot_create_sale(): void
    {
        $this->session->update([
            'status' => 'closed',
            'closed_at' => now(),
            'closing_balance' => 500000,
        ]);

        $response = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 1],
            ],
        ]);

        $response->assertStatus(403);
        $this->assertEquals(10, (int) $this->product->fresh()->stock);
        $this->assertDatabaseCount('sales', 0);
        $this->assertDatabaseCount('sale_details', 0);
        $this->assertDatabaseCount('stock_movements', 0);
        $this->assertDatabaseCount('journal_entries', 0);
    }

    #[Test]
    public function cannot_sell_product_from_another_store(): void
    {
        $otherStore = Store::create([
            'name' => 'Toko Tetangga',
            'slug' => 'toko-tetangga',
            'code' => 'OTHER1',
            'status' => 'active',
        ]);

        $foreignProduct = Product::withoutGlobalScopes()->create([
            'store_id' => $otherStore->id,
            'name' => 'Produk Rahasia Toko Lain',
            'price' => 99000,
            'cost' => 50000,
            'stock' => 25,
        ]);

        $response = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $foreignProduct->id, 'quantity' => 1],
            ],
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors('details.0.product_id');

        $this->assertStringNotContainsString('Produk Rahasia Toko Lain', $response->getContent());
        $this->assertEquals(25, (int) $foreignProduct->fresh()->stock);
        $this->assertDatabaseCount('sales', 0);
        $this->assertDatabaseCount('journal_entries', 0);
    }

    #[Test]
    public function gateway_payment_method_creates_pending_sale_without_deducting_stock_or_posting_journals(): void
    {
        config([
            'midtrans.server_key' => 'Mid-server-SALETEST-LIVE-KEY',
            'midtrans.client_key' => 'Mid-client-SALETEST-LIVE-KEY',
            'midtrans.is_production' => false,
        ]);

        Http::fake([
            'https://app.sandbox.midtrans.com/snap/v1/transactions' => Http::response([
                'token' => 'SNAP-TOKEN-SALETEST-001',
                'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v2/vtweb/SNAP-TOKEN-SALETEST-001',
            ], 201),
        ]);

        $response = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->gatewayMethod->id,
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 2],
            ],
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.payment_status', 'pending')
            ->assertJsonPath('data.snap_data.token', 'SNAP-TOKEN-SALETEST-001');

        $sale = Sale::withoutGlobalScopes()->findOrFail($response->json('data.id'));

        $this->assertSame('pending', $sale->payment_status);
        $this->assertNotEmpty($sale->midtrans_order_id);
        $this->assertSame('SNAP-TOKEN-SALETEST-001', $sale->midtrans_snap_token);
        $this->assertSame('platform_developer', $sale->gateway_type);

        // Stok BELUM berkurang, belum ada mutasi stok, belum ada jurnal
        $this->assertEquals(10, (int) $this->product->fresh()->stock);
        $this->assertDatabaseCount('stock_movements', 0);
        $this->assertDatabaseCount('journal_entries', 0);
    }

    #[Test]
    public function fractional_percent_voucher_rounds_discount_and_final_amount_to_integer_rupiah(): void
    {
        $oddPriceProduct = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Snack Pecahan',
            'price' => 12345,
            'cost' => 5000,
            'stock' => 10,
        ]);

        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'DISC15PCT',
            'type' => 'percent',
            'value' => 15,
            'is_active' => true,
            'valid_from' => now()->subDay(),
            'valid_to' => now()->addDay(),
        ]);

        $response = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'voucher_code' => 'DISC15PCT',
            'details' => [
                ['product_id' => $oddPriceProduct->id, 'quantity' => 1],
            ],
        ]);

        $response->assertCreated();

        $sale = Sale::withoutGlobalScopes()->findOrFail($response->json('data.id'));

        // 12.345 * 15% = 1.851,75 -> round half up = 1.852; final = 12.345 - 1.852 = 10.493
        $this->assertEquals(12345, (float) $sale->total_amount);
        $this->assertEquals(1852, (float) $sale->discount_amount);
        $this->assertEquals(10493, (float) $sale->final_amount);
        $this->assertEquals((int) $sale->tax_amount, (float) $sale->tax_amount);

        // Pastikan jurnal dengan diskon juga tetap seimbang (debit === kredit)
        $journals = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->get();
        $this->assertEquals(
            round((float) $journals->sum('debit'), 2),
            round((float) $journals->sum('credit'), 2)
        );
    }

    #[Test]
    public function expired_or_max_used_voucher_is_rejected_with_422(): void
    {
        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'EXPIREDVCH',
            'type' => 'fixed',
            'value' => 2000,
            'is_active' => true,
            'valid_from' => now()->subDays(10),
            'valid_to' => now()->subMinute(),
        ]);

        $expiredResp = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'voucher_code' => 'EXPIREDVCH',
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 1],
            ],
        ]);
        $expiredResp->assertStatus(422);
        $this->assertDatabaseCount('sales', 0);

        // Voucher dengan max_uses = 1 yang sudah dipakai 1 transaksi paid
        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'MAXEDOUT1',
            'type' => 'fixed',
            'value' => 2000,
            'max_uses' => 1,
            'is_active' => true,
            'valid_from' => now()->subDay(),
            'valid_to' => now()->addDay(),
        ]);

        $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'voucher_code' => 'MAXEDOUT1',
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 1],
            ],
        ])->assertCreated();

        $maxUsedResp = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'voucher_code' => 'MAXEDOUT1',
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 1],
            ],
        ]);
        $maxUsedResp->assertStatus(422);
        $this->assertDatabaseCount('sales', 1);
    }

    #[Test]
    public function duplicate_product_id_in_details_is_rejected_by_validation(): void
    {
        $response = $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 1],
                ['product_id' => $this->product->id, 'quantity' => 2],
            ],
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['details.0.product_id', 'details.1.product_id']);

        $this->assertEquals(10, (int) $this->product->fresh()->stock);
        $this->assertDatabaseCount('sales', 0);
    }

    #[Test]
    public function zero_or_negative_quantity_and_empty_details_are_rejected_with_422(): void
    {
        // quantity = 0
        $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => 0],
            ],
        ])->assertStatus(422)
            ->assertJsonValidationErrors('details.0.quantity');

        // quantity negatif (-2)
        $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $this->product->id, 'quantity' => -2],
            ],
        ])->assertStatus(422)
            ->assertJsonValidationErrors('details.0.quantity');

        // details kosong []
        $this->actingAs($this->cashier, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [],
        ])->assertStatus(422)
            ->assertJsonValidationErrors('details');

        $this->assertEquals(10, (int) $this->product->fresh()->stock);
        $this->assertDatabaseCount('sales', 0);
    }
}
