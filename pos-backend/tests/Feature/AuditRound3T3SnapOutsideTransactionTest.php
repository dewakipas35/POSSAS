<?php

namespace Tests\Feature;

use App\Models\CashierSession;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\Store;
use App\Models\User;
use App\Models\Voucher;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T3SnapOutsideTransactionTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $cashier;
    protected PaymentMethod $qrisMethod;
    protected Product $product;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T3',
            'slug' => 'toko-t3',
            'code' => 'TOKO3',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_t3',
            'email' => 'kasir.t3@example.com',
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

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Americano T3',
            'price' => 20000,
            'cost' => 8000,
            'stock' => 10,
        ]);

        // Gunakan key non-demo agar Snap failure tidak fallback ke DEMO token
        config([
            'midtrans.server_key' => 'Mid-server-LIVE-KEY-T3',
            'midtrans.client_key' => 'Mid-client-LIVE-KEY-T3',
            'midtrans.is_production' => false,
        ]);
    }

    #[Test]
    public function snap_call_runs_outside_db_transaction_and_failure_marks_sale_cancelled_without_consuming_voucher(): void
    {
        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'ONCEONLY',
            'type' => 'fixed',
            'value' => 5000,
            'max_uses' => 1,
            'is_active' => true,
        ]);

        $txLevelDuringSnapCall = null;
        $capturedOrderId = null;

        Http::fake([
            'https://app.sandbox.midtrans.com/snap/v1/transactions' => function ($request) use (&$txLevelDuringSnapCall, &$capturedOrderId) {
                $txLevelDuringSnapCall = DB::transactionLevel();
                $capturedOrderId = $request['transaction_details']['order_id'] ?? null;
                return Http::response(['error_messages' => ['Midtrans gateway unavailable']], 503);
            },
        ]);

        $this->actingAs($this->cashier, 'sanctum')
            ->postJson('/api/v1/sales', [
                'payment_method_id' => $this->qrisMethod->id,
                'voucher_code' => 'ONCEONLY',
                'details' => [
                    ['product_id' => $this->product->id, 'quantity' => 1],
                ],
            ])
            ->assertStatus(502);

        // RefreshDatabase membungkus test dalam 1 transaksi luar; pastikan tidak ada nested transaction (level <= 1)
        // Lebih akurat: bandingkan dengan level awal sebelum request
        $this->assertEquals(1, $txLevelDuringSnapCall, 'HTTP Snap call tidak boleh berada di dalam DB::transaction tambahan.');
        $this->assertNotEmpty($capturedOrderId);

        // Sale harus tetap committed dengan status cancelled & order_id tersimpan
        $sale = Sale::withoutGlobalScopes()->where('midtrans_order_id', $capturedOrderId)->first();
        $this->assertNotNull($sale, 'Sale harus sudah di-commit sebelum panggilan Snap agar webhook selalu menemukannya.');
        $this->assertSame('cancelled', $sale->payment_status);
        $this->assertEquals(10, (int) $this->product->fresh()->stock);

        // Voucher ONCEONLY (max_uses=1) harus tetap tersedia karena sale berstatus cancelled
        $this->actingAs($this->cashier, 'sanctum')
            ->getJson('/api/v1/vouchers/check/ONCEONLY')
            ->assertOk();
    }

    #[Test]
    public function snap_success_stores_token_gateway_type_and_reuses_committed_order_id(): void
    {
        $sentOrderId = null;

        Http::fake([
            'https://app.sandbox.midtrans.com/snap/v1/transactions' => function ($request) use (&$sentOrderId) {
                $sentOrderId = $request['transaction_details']['order_id'] ?? null;
                return Http::response([
                    'token' => 'SNAP-LIVE-TOKEN-XYZ',
                    'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v2/vtweb/SNAP-LIVE-TOKEN-XYZ',
                ], 201);
            },
        ]);

        $resp = $this->actingAs($this->cashier, 'sanctum')
            ->postJson('/api/v1/sales', [
                'payment_method_id' => $this->qrisMethod->id,
                'details' => [
                    ['product_id' => $this->product->id, 'quantity' => 1],
                ],
            ])
            ->assertCreated();

        $sale = Sale::withoutGlobalScopes()->findOrFail($resp->json('data.id'));

        $this->assertSame('pending', $sale->payment_status);
        $this->assertSame($sentOrderId, $sale->midtrans_order_id);
        $this->assertSame('SNAP-LIVE-TOKEN-XYZ', $sale->midtrans_snap_token);
        $this->assertSame('platform_developer', $sale->gateway_type);
        $this->assertSame('SNAP-LIVE-TOKEN-XYZ', $resp->json('data.snap_data.token'));
    }
}
