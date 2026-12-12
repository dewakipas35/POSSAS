<?php

namespace Tests\Feature;

use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound4R2RefundStatusGuardTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;
    protected User $cashier;
    protected PaymentMethod $qrisMethod;
    protected Product $product;
    protected string $globalServerKey = 'Mid-server-R2-GLOBAL-KEY';

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko R2',
            'slug' => 'toko-r2',
            'code' => 'TOKR2',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_r2',
            'email' => 'owner.r2@example.com',
            'password' => Hash::make('OwnerStrong2!'),
        ]);
        $this->superadmin->assignRole('Superadmin');

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_r2',
            'email' => 'kasir.r2@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Espresso R2',
            'price' => 50000,
            'cost' => 20000,
            'stock' => 10,
        ]);

        config([
            'midtrans.server_key' => $this->globalServerKey,
            'midtrans.is_production' => false,
        ]);
    }

    private function createUnbookedSale(string $orderId, string $status): Sale
    {
        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => $status,
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => $orderId,
            'midtrans_transaction_id' => 'TRX-UNBOOKED-' . $orderId,
        ]);

        SaleDetail::create([
            'sale_id' => $sale->id,
            'product_id' => $this->product->id,
            'quantity' => 2,
            'price_per_unit' => 50000,
            'subtotal' => 100000,
            'cost_per_unit' => 20000,
        ]);

        return $sale;
    }

    private function sendSignedCallback(string $orderId, string $transactionStatus, array $extra = [])
    {
        $gross = '100000.00';
        $statusCode = '200';
        $sig = hash('sha512', $orderId . $statusCode . $gross . $this->globalServerKey);

        return $this->postJson('/api/v1/midtrans/callback', array_merge([
            'order_id' => $orderId,
            'status_code' => $statusCode,
            'gross_amount' => $gross,
            'signature_key' => $sig,
            'transaction_status' => $transactionStatus,
            'transaction_id' => 'TRX-' . $orderId,
            'payment_type' => 'qris',
        ], $extra));
    }

    #[Test]
    public function refund_and_partial_refund_on_needs_reconciliation_or_pending_never_post_journals_or_mark_paid(): void
    {
        // 1. Sale berstatus needs_reconciliation (late settlement setelah cancel -> tidak punya jurnal asli & stok tidak dipotong)
        $reconSale = $this->createUnbookedSale('POS-R2-RECON-1', 'needs_reconciliation');

        // 1a. Webhook partial_refund -> TIDAK boleh mengubah status ke paid, TIDAK boleh membuat jurnal pembalik
        $this->sendSignedCallback($reconSale->midtrans_order_id, 'partial_refund', [
            'refund_amount' => 30000,
        ])->assertOk();

        $reconSale->refresh();
        $this->assertSame('needs_reconciliation', $reconSale->payment_status);
        $this->assertEquals(30000.0, (float) $reconSale->gateway_refunded_amount);
        $this->assertSame(
            0,
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', Sale::class)
                ->where('journalable_id', $reconSale->id)
                ->count()
        );
        $this->assertSame(10, (int) $this->product->fresh()->stock);

        // 1b. Webhook refund penuh pada needs_reconciliation -> TETAP tidak membuat jurnal pembalik, status tetap needs_reconciliation untuk ditutup via T4
        $this->sendSignedCallback($reconSale->midtrans_order_id, 'refund')->assertOk();

        $reconSale->refresh();
        $this->assertSame('needs_reconciliation', $reconSale->payment_status);
        $this->assertEquals(100000.0, (float) $reconSale->gateway_refunded_amount);
        $this->assertSame(
            0,
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', Sale::class)
                ->where('journalable_id', $reconSale->id)
                ->count()
        );
        $this->assertSame(10, (int) $this->product->fresh()->stock);

        // Alur T4 (resolveSaleReconciliation) tetap bisa menutupnya
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson("/api/v1/sales/{$reconSale->id}/resolve-reconciliation", [
                'action' => 'mark_refunded',
                'note' => 'Sudah direfund lewat dashboard Midtrans',
            ])
            ->assertOk();
        $this->assertSame('refunded', $reconSale->fresh()->payment_status);

        // 2. Sale berstatus pending (tanpa jurnal) menerima partial_refund -> TIDAK boleh berubah menjadi paid atau masuk saldo payout
        $pendingSale = $this->createUnbookedSale('POS-R2-PENDING-1', 'pending');
        $this->sendSignedCallback($pendingSale->midtrans_order_id, 'partial_refund', [
            'refund_amount' => 25000,
        ])->assertOk();

        $pendingSale->refresh();
        $this->assertSame('pending', $pendingSale->payment_status);
        $this->assertSame(
            0,
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', Sale::class)
                ->where('journalable_id', $pendingSale->id)
                ->count()
        );

        // Saldo payout harus 0 (sale pending tidak bocor ke hitungan payout)
        $summary = $this->actingAs($this->superadmin, 'sanctum')
            ->getJson('/api/v1/payouts/summary')
            ->assertOk();
        $this->assertEquals(0.0, (float) $summary->json('financials.total_qris_sales'));
    }

    #[Test]
    public function refund_on_settled_paid_sale_with_original_journal_preserves_reversal_and_stock_restore(): void
    {
        $orderId = 'POS-R2-PAID-1';
        $sale = $this->createUnbookedSale($orderId, 'pending');

        Http::fake([
            "https://api.sandbox.midtrans.com/v2/{$orderId}/status" => Http::response([
                'status_code' => '200',
                'order_id' => $orderId,
                'gross_amount' => '100000.00',
                'transaction_status' => 'settlement',
                'transaction_id' => 'TRX-SETTLED-R2',
                'payment_type' => 'qris',
            ], 200),
        ]);

        // Settle dulu secara sah (membuat jurnal penjualan asli + potong stok 10 -> 8)
        $this->sendSignedCallback($orderId, 'settlement')->assertOk();
        $sale->refresh();
        $this->assertSame('paid', $sale->payment_status);
        $this->assertSame(8, (int) $this->product->fresh()->stock);
        $initialJournalCount = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->count();
        $this->assertGreaterThan(0, $initialJournalCount);

        // Sekarang refund penuh -> jurnal pembalik uang + HPP dibuat & stok kembali 8 -> 10
        $this->sendSignedCallback($orderId, 'refund')->assertOk();
        $sale->refresh();
        $this->assertSame('refunded', $sale->payment_status);
        $this->assertSame(10, (int) $this->product->fresh()->stock);
        $afterRefundJournalCount = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->count();
        $this->assertGreaterThan($initialJournalCount, $afterRefundJournalCount);
    }
}
