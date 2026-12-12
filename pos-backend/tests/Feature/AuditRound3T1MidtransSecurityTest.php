<?php

namespace Tests\Feature;

use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\Setting;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T1MidtransSecurityTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $cashier;
    protected PaymentMethod $qrisMethod;
    protected Product $product;
    protected string $globalServerKey = 'Mid-server-GLOBAL-PLATFORM-KEY-999';
    protected string $customServerKey = 'Mid-server-STORE-CUSTOM-KEY-777';

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko Security T1',
            'slug' => 'toko-sec-t1',
            'code' => 'SECT1',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_t1',
            'email' => 'kasir.t1@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Espresso T1',
            'price' => 25000,
            'cost' => 10000,
            'stock' => 20,
        ]);

        // Set global platform server key via config (fallback global)
        config([
            'midtrans.server_key' => $this->globalServerKey,
            'midtrans.is_production' => false,
        ]);

        // Store configures its own custom server key
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => $this->store->id, 'key' => 'midtrans_server_key'],
            ['value' => $this->customServerKey]
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => $this->store->id, 'key' => 'midtrans_is_production'],
            ['value' => 'false']
        );
    }

    private function createSale(string $gatewayType, string $orderId, float $amount = 50000): Sale
    {
        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => $amount,
            'tax_amount' => 0,
            'discount_amount' => 0,
            'final_amount' => $amount,
            'payment_status' => 'pending',
            'gateway_type' => $gatewayType,
            'midtrans_order_id' => $orderId,
        ]);

        SaleDetail::create([
            'sale_id' => $sale->id,
            'product_id' => $this->product->id,
            'quantity' => 2,
            'price_per_unit' => 25000,
            'subtotal' => $amount,
            'cost_per_unit' => 10000,
        ]);

        return $sale;
    }

    #[Test]
    public function custom_key_signature_cannot_forgedly_settle_platform_developer_sale(): void
    {
        $sale = $this->createSale('platform_developer', 'POS-PLAT-001');
        $forgedSig = hash('sha512', 'POS-PLAT-001' . '200' . '50000.00' . $this->customServerKey);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-PLAT-001',
            'status_code' => '200',
            'gross_amount' => '50000.00',
            'signature_key' => $forgedSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-FORGED-001',
            'payment_type' => 'qris',
        ])->assertStatus(403);

        $this->assertSame('pending', $sale->fresh()->payment_status);
        $this->assertEquals(20, (int) $this->product->fresh()->stock);
    }

    #[Test]
    public function global_key_signature_with_confirmed_status_api_settles_platform_sale(): void
    {
        $sale = $this->createSale('platform_developer', 'POS-PLAT-002');
        $validGlobalSig = hash('sha512', 'POS-PLAT-002' . '200' . '50000.00' . $this->globalServerKey);

        Http::fake([
            'https://api.sandbox.midtrans.com/v2/POS-PLAT-002/status' => Http::response([
                'status_code' => '200',
                'order_id' => 'POS-PLAT-002',
                'gross_amount' => '50000.00',
                'transaction_status' => 'settlement',
                'transaction_id' => 'TRX-PLAT-002',
                'payment_type' => 'qris',
            ], 200),
        ]);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-PLAT-002',
            'status_code' => '200',
            'gross_amount' => '50000.00',
            'signature_key' => $validGlobalSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-PLAT-002',
            'payment_type' => 'qris',
        ])->assertOk();

        $this->assertSame('paid', $sale->fresh()->payment_status);
        $this->assertEquals(18, (int) $this->product->fresh()->stock);
    }

    #[Test]
    public function platform_sale_returns_503_and_stays_pending_when_midtrans_status_api_unreachable(): void
    {
        $sale = $this->createSale('platform_developer', 'POS-PLAT-503');
        $validGlobalSig = hash('sha512', 'POS-PLAT-503' . '200' . '50000.00' . $this->globalServerKey);

        Http::fake([
            'https://api.sandbox.midtrans.com/v2/POS-PLAT-503/status' => Http::response([], 500),
        ]);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-PLAT-503',
            'status_code' => '200',
            'gross_amount' => '50000.00',
            'signature_key' => $validGlobalSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-PLAT-503',
            'payment_type' => 'qris',
        ])->assertStatus(503);

        $this->assertSame('pending', $sale->fresh()->payment_status);
        $this->assertEquals(20, (int) $this->product->fresh()->stock);
    }

    #[Test]
    public function store_custom_sale_with_custom_key_signature_settles_to_paid(): void
    {
        $sale = $this->createSale('store_custom', 'POS-CUST-003');
        $validCustomSig = hash('sha512', 'POS-CUST-003' . '200' . '50000.00' . $this->customServerKey);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-CUST-003',
            'status_code' => '200',
            'gross_amount' => '50000.00',
            'signature_key' => $validCustomSig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-CUST-003',
            'payment_type' => 'qris',
        ])->assertOk();

        $this->assertSame('paid', $sale->fresh()->payment_status);
        $this->assertEquals(18, (int) $this->product->fresh()->stock);
    }

    #[Test]
    public function mismatched_order_id_with_pos_regex_prefix_is_rejected_404(): void
    {
        $sale = $this->createSale('store_custom', 'POS-REAL-999');
        $fakeOrderId = "POS-{$sale->id}-9999999";
        $sig = hash('sha512', $fakeOrderId . '200' . '50000.00' . $this->customServerKey);

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => $fakeOrderId,
            'status_code' => '200',
            'gross_amount' => '50000.00',
            'signature_key' => $sig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-REGEX-FAKE',
            'payment_type' => 'qris',
        ])->assertStatus(404);

        $this->assertSame('pending', $sale->fresh()->payment_status);
    }
}
