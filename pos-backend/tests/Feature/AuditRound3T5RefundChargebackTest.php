<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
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

class AuditRound3T5RefundChargebackTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;
    protected User $cashier;
    protected PaymentMethod $qrisMethod;
    protected Product $product;
    protected string $globalServerKey = 'Mid-server-T5-GLOBAL-KEY';

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T5',
            'slug' => 'toko-t5',
            'code' => 'TOKO5',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_t5',
            'email' => 'owner.t5@example.com',
            'password' => Hash::make('OwnerStrong5!'),
        ]);
        $this->superadmin->assignRole('Superadmin');

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_t5',
            'email' => 'kasir.t5@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Cappuccino T5',
            'price' => 50000,
            'cost' => 20000,
            'stock' => 10,
        ]);

        config([
            'midtrans.server_key' => $this->globalServerKey,
            'midtrans.is_production' => false,
        ]);
    }

    private function createAndSettleSale(string $orderId, int $qty = 2, float $tax = 10000): Sale
    {
        $total = $qty * 50000;
        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => $total,
            'discount_amount' => 0,
            'tax_amount' => $tax,
            'final_amount' => $total,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => $orderId,
        ]);

        SaleDetail::create([
            'sale_id' => $sale->id,
            'product_id' => $this->product->id,
            'quantity' => $qty,
            'price_per_unit' => 50000,
            'subtotal' => $total,
            'cost_per_unit' => 20000,
        ]);

        $grossStr = number_format($total, 2, '.', '');
        Http::fake([
            "https://api.sandbox.midtrans.com/v2/{$orderId}/status" => Http::response([
                'status_code' => '200',
                'order_id' => $orderId,
                'gross_amount' => $grossStr,
                'transaction_status' => 'settlement',
                'transaction_id' => 'TRX-' . $orderId,
                'payment_type' => 'qris',
            ], 200),
        ]);

        $sig = hash('sha512', $orderId . '200' . $grossStr . $this->globalServerKey);
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => $orderId,
            'status_code' => '200',
            'gross_amount' => $grossStr,
            'signature_key' => $sig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-' . $orderId,
            'payment_type' => 'qris',
        ])->assertOk();

        return $sale->fresh();
    }

    #[Test]
    public function partial_refund_keeps_sale_paid_posts_proportional_reversal_idempotently_and_reduces_payout_balance(): void
    {
        $sale = $this->createAndSettleSale('POS-T5-PARTIAL', 2, 10000); // final = 100.000, tax = 10.000, stok 10 -> 8
        $this->assertEquals(8, (int) $this->product->fresh()->stock);

        $sig = hash('sha512', 'POS-T5-PARTIAL' . '200' . '100000.00' . $this->globalServerKey);
        $payload = [
            'order_id' => 'POS-T5-PARTIAL',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'signature_key' => $sig,
            'transaction_status' => 'partial_refund',
            'refund_amount' => '30000.00',
            'transaction_id' => 'TRX-POS-T5-PARTIAL',
            'payment_type' => 'qris',
        ];

        $this->postJson('/api/v1/midtrans/callback', $payload)->assertOk();
        // Kirim ulang webhook identical -> harus idempotent (tidak dobel jurnal!)
        $this->postJson('/api/v1/midtrans/callback', $payload)->assertOk();

        $sale->refresh();
        $this->assertSame('paid', $sale->payment_status);
        $this->assertEquals(30000.0, (float) $sale->gateway_refunded_amount);

        // Cek jurnal pembalik bank 1102 kredit tepat 30.000 (bukan 60.000)
        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '1102')->firstOrFail();
        $bankCredits = (float) JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->where('account_id', $bankAccount->id)
            ->sum('credit');
        $this->assertEquals(30000.0, $bankCredits);

        // Cek saldo payout mengurangi 30.000 (bukan membuang seluruh 100.000)
        $summary = $this->actingAs($this->superadmin, 'sanctum')
            ->getJson('/api/v1/payouts/summary')
            ->assertOk();
        $this->assertEquals(70000.0, (float) $summary->json('financials.net_sales_gross'));
    }

    #[Test]
    public function full_refund_posts_full_reversal_and_restores_stock_once(): void
    {
        $sale = $this->createAndSettleSale('POS-T5-FULL', 2, 0); // final = 100.000, stok 10 -> 8
        $this->assertEquals(8, (int) $this->product->fresh()->stock);

        $sig = hash('sha512', 'POS-T5-FULL' . '200' . '100000.00' . $this->globalServerKey);
        $payload = [
            'order_id' => 'POS-T5-FULL',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'signature_key' => $sig,
            'transaction_status' => 'refund',
            'refund_amount' => '100000.00',
            'transaction_id' => 'TRX-POS-T5-FULL',
            'payment_type' => 'qris',
        ];

        $this->postJson('/api/v1/midtrans/callback', $payload)->assertOk();
        // Kirim ulang -> tidak dobel stok atau jurnal
        $this->postJson('/api/v1/midtrans/callback', $payload)->assertOk();

        $sale->refresh();
        $this->assertSame('refunded', $sale->payment_status);
        $this->assertEquals(100000.0, (float) $sale->gateway_refunded_amount);
        $this->assertEquals(10, (int) $this->product->fresh()->stock);

        $inMovements = StockMovement::withoutGlobalScopes()
            ->where('sourceable_type', Sale::class)
            ->where('sourceable_id', $sale->id)
            ->where('movement_type', 'IN')
            ->sum('quantity');
        $this->assertEquals(2, (int) $inMovements);

        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '1102')->firstOrFail();
        $bankCredits = (float) JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->where('account_id', $bankAccount->id)
            ->sum('credit');
        $this->assertEquals(100000.0, $bankCredits);
    }

    #[Test]
    public function chargeback_posts_money_reversal_without_restoring_stock(): void
    {
        $sale = $this->createAndSettleSale('POS-T5-CB', 2, 0); // final = 100.000, stok 10 -> 8
        $this->assertEquals(8, (int) $this->product->fresh()->stock);

        $sig = hash('sha512', 'POS-T5-CB' . '200' . '100000.00' . $this->globalServerKey);
        $payload = [
            'order_id' => 'POS-T5-CB',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'signature_key' => $sig,
            'transaction_status' => 'chargeback',
            'transaction_id' => 'TRX-POS-T5-CB',
            'payment_type' => 'credit_card',
        ];

        $this->postJson('/api/v1/midtrans/callback', $payload)->assertOk();

        $sale->refresh();
        $this->assertSame('chargeback', $sale->payment_status);
        // Stok TIDAK boleh kembali pada chargeback!
        $this->assertEquals(8, (int) $this->product->fresh()->stock);

        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '1102')->firstOrFail();
        $bankCredits = (float) JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->where('account_id', $bankAccount->id)
            ->sum('credit');
        $this->assertEquals(100000.0, $bankCredits);
    }
}
