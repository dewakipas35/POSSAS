<?php

namespace Tests\Feature;

use App\Models\CashierSession;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\Setting;
use App\Models\Store;
use App\Models\User;
use App\Models\Voucher;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T2VoucherRoundingTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $cashier;
    protected PaymentMethod $cashMethod;
    protected PaymentMethod $qrisMethod;
    protected Product $product;
    protected string $globalServerKey = 'Mid-server-T2-GLOBAL-KEY';

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T2',
            'slug' => 'toko-t2',
            'code' => 'TOKO2',
            'status' => 'active',
            'tax_rate_percent' => 11,
        ]);
        $this->store->update(['tax_rate_percent' => 11]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_t2',
            'email' => 'kasir.t2@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');

        CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'opening_balance' => 100000,
            'status' => 'open',
            'opened_at' => now(),
        ]);

        $this->cashMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('type', 'cash')
            ->firstOrFail();

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Item Pecahan',
            'price' => 12345,
            'cost' => 5000,
            'stock' => 20,
        ]);

        config([
            'midtrans.server_key' => $this->globalServerKey,
            'midtrans.is_production' => false,
        ]);
    }

    #[Test]
    public function percent_voucher_rounds_half_up_to_integer_rupiah_and_webhook_accepts_integer_gross_amount(): void
    {
        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'PROMO15',
            'type' => 'percent',
            'value' => 15,
            'is_active' => true,
        ]);

        // Check voucher endpoint returns calculated rounded discount when total is provided
        $this->actingAs($this->cashier, 'sanctum')
            ->getJson('/api/v1/vouchers/check/PROMO15?total=12345')
            ->assertOk()
            ->assertJsonPath('data.discount_amount', 1852);

        Http::fake([
            'https://app.sandbox.midtrans.com/snap/v1/transactions' => Http::response([
                'token' => 'SNAP-TOKEN-T2',
                'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v2/vtweb/SNAP-TOKEN-T2',
            ], 201),
            'https://api.sandbox.midtrans.com/v2/*/status' => Http::response([
                'status_code' => '200',
                'gross_amount' => '10493.00',
                'transaction_status' => 'settlement',
                'transaction_id' => 'TRX-T2-001',
                'payment_type' => 'qris',
            ], 200),
        ]);

        $saleResp = $this->actingAs($this->cashier, 'sanctum')
            ->postJson('/api/v1/sales', [
                'payment_method_id' => $this->qrisMethod->id,
                'voucher_code' => 'PROMO15',
                'details' => [
                    ['product_id' => $this->product->id, 'quantity' => 1],
                ],
            ])
            ->assertCreated();

        $sale = Sale::withoutGlobalScopes()->findOrFail($saleResp->json('data.id'));

        // 12345 * 15% = 1851.75 -> round half up = 1852; final = 12345 - 1852 = 10493
        $this->assertEquals(12345, (float) $sale->total_amount);
        $this->assertEquals(1852, (float) $sale->discount_amount);
        $this->assertEquals(10493, (float) $sale->final_amount);
        $this->assertEquals((int) $sale->tax_amount, (float) $sale->tax_amount);

        // Webhook with "10493.00" must be accepted
        $sig = hash('sha512', $sale->midtrans_order_id . '200' . '10493.00' . $this->globalServerKey);
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => $sale->midtrans_order_id,
            'status_code' => '200',
            'gross_amount' => '10493.00',
            'signature_key' => $sig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-T2-001',
            'payment_type' => 'qris',
        ])->assertOk();

        $this->assertSame('paid', $sale->fresh()->payment_status);
    }

    #[Test]
    public function fixed_fractional_voucher_is_rounded_to_integer_rupiah(): void
    {
        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'FIXFRAC',
            'type' => 'fixed',
            'value' => 1500.75,
            'is_active' => true,
        ]);

        $saleResp = $this->actingAs($this->cashier, 'sanctum')
            ->postJson('/api/v1/sales', [
                'payment_method_id' => $this->cashMethod->id,
                'voucher_code' => 'FIXFRAC',
                'details' => [
                    ['product_id' => $this->product->id, 'quantity' => 1],
                ],
            ])
            ->assertCreated();

        $sale = Sale::withoutGlobalScopes()->findOrFail($saleResp->json('data.id'));

        $this->assertEquals(1501, (float) $sale->discount_amount);
        $this->assertEquals(10844, (float) $sale->final_amount);
    }

    #[Test]
    public function webhook_accepts_legacy_fractional_sale_when_rounded_integers_match(): void
    {
        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 12345,
            'discount_amount' => 1851.75,
            'tax_amount' => 0,
            'final_amount' => 10493.25,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-LEGACY-FRAC-1',
        ]);
        SaleDetail::create([
            'sale_id' => $sale->id,
            'product_id' => $this->product->id,
            'quantity' => 1,
            'price_per_unit' => 12345,
            'subtotal' => 12345,
            'cost_per_unit' => 5000,
        ]);

        Http::fake([
            'https://api.sandbox.midtrans.com/v2/POS-LEGACY-FRAC-1/status' => Http::response([
                'status_code' => '200',
                'order_id' => 'POS-LEGACY-FRAC-1',
                'gross_amount' => '10493.00',
                'transaction_status' => 'settlement',
                'transaction_id' => 'TRX-LEGACY-1',
                'payment_type' => 'qris',
            ], 200),
        ]);

        $sig = hash('sha512', 'POS-LEGACY-FRAC-1' . '200' . '10493.00' . $this->globalServerKey);
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-LEGACY-FRAC-1',
            'status_code' => '200',
            'gross_amount' => '10493.00',
            'signature_key' => $sig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-LEGACY-1',
            'payment_type' => 'qris',
        ])->assertOk();

        $this->assertSame('paid', $sale->fresh()->payment_status);
    }
}
