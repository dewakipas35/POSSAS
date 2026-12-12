<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Category;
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
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound7R7ToR10Test extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;
    protected CashierSession $session;
    protected PaymentMethod $qrisMethod;
    protected PaymentMethod $cashMethod;
    protected Category $category;
    protected string $globalKey = 'Mid-server-GLOBAL-R7';

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko R7',
            'slug' => 'toko-r7',
            'code' => 'TOKR7',
            'status' => 'active',
        ]);
        $this->store->update([
            'tax_rate_percent' => 11,
            'payout_bank_name' => 'BCA',
            'payout_account_number' => '1234567890',
            'payout_account_holder' => 'Owner R7',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_r7',
            'email' => 'owner.r7@example.com',
            'password' => Hash::make('OwnerR7Strong!'),
        ]);
        $this->superadmin->assignRole('Superadmin');
        Sanctum::actingAs($this->superadmin);

        $this->session = CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'opening_balance' => 500000,
            'opened_at' => now()->subMinute(),
            'status' => 'open',
        ]);

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->cashMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('type', 'cash')
            ->firstOrFail();

        $this->category = Category::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Kategori R7',
        ]);

        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_server_key'],
            ['value' => $this->globalKey]
        );
        config([
            'midtrans.server_key' => $this->globalKey,
            'midtrans.is_production' => false,
        ]);
        \Illuminate\Support\Facades\Cache::forget('system.settings');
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

    private function createProduct(string $name, float $price, float $cost, int $stock = 20): Product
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

    private function sig(string $orderId, string $statusCode, string $gross): string
    {
        return hash('sha512', $orderId . $statusCode . $gross . $this->globalKey);
    }

    private function createSaleWithDetail(Product $product, int $qty, string $orderId, string $status = 'pending', float $taxAmount = 0): Sale
    {
        $total = $product->price * $qty;
        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'cashier_session_id' => $this->session->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => $total,
            'discount_amount' => 0,
            'tax_amount' => $taxAmount,
            'final_amount' => $total,
            'payment_status' => $status,
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => $orderId,
            'midtrans_transaction_id' => $status === 'paid' ? "TX-{$orderId}" : null,
        ]);
        SaleDetail::create([
            'sale_id' => $sale->id,
            'product_id' => $product->id,
            'quantity' => $qty,
            'price_per_unit' => $product->price,
            'cost_per_unit' => $product->cost,
            'subtotal' => $total,
        ]);

        return $sale;
    }

    private function assertSaleAccountingInvariants(Sale $sale): void
    {
        $sale->refresh();
        $returnIds = $sale->returns()->withoutGlobalScopes()->pluck('id')->all();

        $entries = JournalEntry::withoutGlobalScopes()
            ->where('store_id', $sale->store_id)
            ->where(function ($q) use ($sale, $returnIds) {
                $q->where(function ($sq) use ($sale) {
                    $sq->where('journalable_type', Sale::class)
                        ->where('journalable_id', $sale->id);
                });
                if (!empty($returnIds)) {
                    $q->orWhere(function ($sq) use ($returnIds) {
                        $sq->where('journalable_type', SaleReturn::class)
                            ->whereIn('journalable_id', $returnIds);
                    });
                }
            })
            ->get();

        // Invarian 1: Total Debit === Total Kredit untuk seluruh jurnal sale + retur
        $this->assertEqualsWithDelta(
            (float) $entries->sum('debit'),
            (float) $entries->sum('credit'),
            0.01,
            "Jurnal tidak seimbang untuk Sale #{$sale->id}"
        );

        // Invarian 2: Total kredit ke Bank (1102) / Kas (1101) akibat refund + retur <= final_amount
        $cashBankAccountIds = Account::withoutGlobalScopes()
            ->where('store_id', $sale->store_id)
            ->whereIn('code', ['1101', '1102'])
            ->pluck('id')
            ->all();

        $totalBankCashCredits = round(
            (float) $entries->whereIn('account_id', $cashBankAccountIds)->sum('credit'),
            2
        );
        $this->assertLessThanOrEqual(
            round((float) $sale->final_amount + 0.01, 2),
            $totalBankCashCredits,
            "Total kredit Bank/Kas ({$totalBankCashCredits}) melebihi final_amount ({$sale->final_amount}) untuk Sale #{$sale->id}"
        );
    }

    private function assertPayoutMatchesBankLedger(): void
    {
        $bankAccount = Account::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('code', '1102')
            ->firstOrFail();

        $ledgerBankBalance = round(
            (float) JournalEntry::withoutGlobalScopes()->where('account_id', $bankAccount->id)->sum('debit')
            - (float) JournalEntry::withoutGlobalScopes()->where('account_id', $bankAccount->id)->sum('credit'),
            2
        );

        $summary = $this->getJson('/api/v1/payouts/summary')->assertOk()->json();
        $availableBalance = (float) ($summary['financials']['available_balance'] ?? -999999);

        $this->assertEqualsWithDelta(
            max(0.0, floor($ledgerBankBalance)),
            $availableBalance,
            0.01,
            "Saldo payout ({$availableBalance}) selisih dengan saldo Bank 1102 di Buku Besar ({$ledgerBankBalance})"
        );
    }

    #[Test]
    public function r7_scenario_1_booked_partial_refund_manual_return_conflict_and_accept_payment_rules(): void
    {
        $this->assertTrue(
            Schema::hasColumn('sales', 'gateway_refund_journaled_amount'),
            'Kolom sales.gateway_refund_journaled_amount wajib tersedia.'
        );

        $product = $this->createProduct('Kopi R7 S1', 50000, 20000, 10);
        // Seed penjualan QRIS pendamping 200.000 (fee 2.000 -> Bank 1102 +198.000) agar saldo Bank positif untuk cek paritas payout
        $baselineSale = $this->createSaleWithDetail($product, 4, 'POS-R7-BASE-1', 'pending', 0);
        $sale = $this->createSaleWithDetail($product, 2, 'POS-R7-S1', 'pending', 9910); // 100.000, PPN 9.910

        Http::fake([
            '*/v2/POS-R7-BASE-1/status' => Http::response([
                'status_code' => '200',
                'order_id' => 'POS-R7-BASE-1',
                'transaction_id' => 'TX-R7-BASE-1',
                'transaction_status' => 'settlement',
                'payment_type' => 'qris',
                'gross_amount' => '200000.00',
            ], 200),
            '*/v2/POS-R7-S1/status' => Http::sequence()
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-R7-S1',
                    'transaction_id' => 'TX-R7-S1',
                    'transaction_status' => 'settlement',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                ], 200)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-R7-S1',
                    'transaction_id' => 'TX-R7-S1',
                    'transaction_status' => 'partial_refund',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                    'refund_amount' => '30000.00',
                ], 200)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-R7-S1',
                    'transaction_id' => 'TX-R7-S1',
                    'transaction_status' => 'partial_refund',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                    'refund_amount' => '60000.00', // 50k manual + 60k gateway = 110k > 100k -> konflik!
                ], 200),
        ]);

        // Settle baseline (stok 10 -> 6)
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-R7-BASE-1',
            'status_code' => '200',
            'gross_amount' => '200000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-R7-BASE-1',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-R7-BASE-1', '200', '200000.00'),
        ])->assertOk();

        // 1) Settle Sale S1 (stok 6 -> 4)
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-R7-S1',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-R7-S1',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-R7-S1', '200', '100000.00'),
        ])->assertOk();

        // 2) Partial refund 30.000 dijurnal -> gateway_refund_journaled_amount == 30.000
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-R7-S1',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'partial_refund',
            'refund_amount' => '30000.00',
            'transaction_id' => 'TX-R7-S1',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-R7-S1', '200', '100000.00'),
        ])->assertOk();

        $sale->refresh();
        $this->assertEquals(30000.0, (float) $sale->gateway_refunded_amount);
        $this->assertEquals(30000.0, (float) $sale->gateway_refund_journaled_amount);

        // 3) Retur manual 1 pcs (50.000) -> stok 4 -> 5
        $this->postJson("/api/v1/sales/{$sale->id}/returns", [
            'details' => [['product_id' => $product->id, 'quantity' => 1]],
            'notes' => 'Retur manual 1 pcs',
        ])->assertCreated();
        $this->assertEquals(5, $product->fresh()->stock);

        // 4) Webhook partial_refund 60.000 -> 50k manual + 60k gateway = 110k > 100k -> needs_reconciliation!
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-R7-S1',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'partial_refund',
            'refund_amount' => '60000.00',
            'transaction_id' => 'TX-R7-S1',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-R7-S1', '200', '100000.00'),
        ])->assertOk();

        $sale->refresh();
        $this->assertSame('needs_reconciliation', $sale->payment_status);
        $this->assertEquals(60000.0, (float) $sale->gateway_refunded_amount);
        $this->assertEquals(30000.0, (float) $sale->gateway_refund_journaled_amount);

        // 5a) accept_payment saat kelebihan over-refund (unbooked 30k > batas sisa 20k) WAJIB ditolak 422 + Log::critical + activity
        Log::spy();
        $excessRes = $this->postJson("/api/v1/sales/{$sale->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Coba accept saat ada kelebihan over-refund',
        ]);
        $excessRes->assertStatus(422);
        $this->assertStringContainsString('mark_refunded', (string) $excessRes->json('message'));
        $this->assertSame('needs_reconciliation', $sale->fresh()->payment_status);
        Log::shouldHaveReceived('critical')->atLeast()->once();
        if (Schema::hasTable('activity_log')) {
            $this->assertTrue(
                DB::table('activity_log')
                    ->where('subject_type', Sale::class)
                    ->where('subject_id', $sale->id)
                    ->where('description', 'like', '%over-refund%')
                    ->exists()
            );
        }

        // 5b) BOOKED + accept_payment ketika unbooked <= batas sisa (mis. gateway_refunded_amount = 45.000 -> unbooked 15.000 <= cap 20.000):
        //     Hanya menjurnal selisih 15.000, TIDAK potong stok ulang, status kembali ke paid, saldo payout == buku besar, resolve kedua ditolak!
        $sale->update(['gateway_refunded_amount' => 45000]);
        $stockBeforeAccept = $product->fresh()->stock; // 5

        $this->postJson("/api/v1/sales/{$sale->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Terima pembayaran setelah verifikasi refund parsial 45k',
        ])->assertOk();

        $sale->refresh();
        $this->assertSame('paid', $sale->payment_status);
        $this->assertEquals(45000.0, (float) $sale->gateway_refund_journaled_amount);
        $this->assertEquals($stockBeforeAccept, $product->fresh()->stock); // Stok tidak dipotong ulang
        $this->assertSaleAccountingInvariants($sale);
        $this->assertPayoutMatchesBankLedger();

        // Resolve kedua WAJIB ditolak 422
        $this->postJson("/api/v1/sales/{$sale->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Double resolve harus ditolak',
        ])->assertStatus(422);
    }

    #[Test]
    public function r7_scenario_2_booked_conflict_mark_refunded_reverses_only_remaining_portion_and_restores_remaining_stock_once(): void
    {
        $product = $this->createProduct('Latte R7 S2', 50000, 20000, 10);
        $baselineSale = $this->createSaleWithDetail($product, 4, 'POS-R7-BASE-2', 'pending', 0);
        $sale = $this->createSaleWithDetail($product, 2, 'POS-R7-S2', 'pending', 9910); // 100.000, PPN 9.910

        Http::fake([
            '*/v2/POS-R7-BASE-2/status' => Http::response([
                'status_code' => '200',
                'order_id' => 'POS-R7-BASE-2',
                'transaction_id' => 'TX-R7-BASE-2',
                'transaction_status' => 'settlement',
                'payment_type' => 'qris',
                'gross_amount' => '200000.00',
            ], 200),
            '*/v2/POS-R7-S2/status' => Http::sequence()
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-R7-S2',
                    'transaction_id' => 'TX-R7-S2',
                    'transaction_status' => 'settlement',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                ], 200)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-R7-S2',
                    'transaction_id' => 'TX-R7-S2',
                    'transaction_status' => 'partial_refund',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                    'refund_amount' => '30000.00',
                ], 200)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-R7-S2',
                    'transaction_id' => 'TX-R7-S2',
                    'transaction_status' => 'refund',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                    'refund_amount' => '100000.00',
                ], 200),
        ]);

        // Settle baseline (stok 10 -> 6)
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-R7-BASE-2',
            'status_code' => '200',
            'gross_amount' => '200000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-R7-BASE-2',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-R7-BASE-2', '200', '200000.00'),
        ])->assertOk();

        // Settle S2 (stok 6 -> 4)
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-R7-S2',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-R7-S2',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-R7-S2', '200', '100000.00'),
        ])->assertOk();

        // Partial refund 30k dijurnal
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-R7-S2',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'partial_refund',
            'refund_amount' => '30000.00',
            'transaction_id' => 'TX-R7-S2',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-R7-S2', '200', '100000.00'),
        ])->assertOk();

        // Retur manual 1 pcs (50k) -> stok 4 -> 5
        $this->postJson("/api/v1/sales/{$sale->id}/returns", [
            'details' => [['product_id' => $product->id, 'quantity' => 1]],
            'notes' => 'Retur manual 1 pcs sebelum refund penuh Midtrans',
        ])->assertCreated();
        $this->assertEquals(5, $product->fresh()->stock);

        // Full refund webhook -> konflik -> needs_reconciliation
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-R7-S2',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'refund',
            'refund_amount' => '100000.00',
            'transaction_id' => 'TX-R7-S2',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-R7-S2', '200', '100000.00'),
        ])->assertOk();
        $this->assertSame('needs_reconciliation', $sale->fresh()->payment_status);

        // Resolve dengan mark_refunded -> sisa uang 20.000 (100k - 50k manual - 30k sudah dijurnal) + sisa stok 1 pcs (5 -> 6) + sisa HPP 20.000
        $this->postJson("/api/v1/sales/{$sale->id}/resolve-reconciliation", [
            'action' => 'mark_refunded',
            'note' => 'Tutup konflik sebagai refunded penuh',
        ])->assertOk();

        $sale->refresh();
        $this->assertSame('refunded', $sale->payment_status);
        $this->assertEquals(50000.0, (float) $sale->gateway_refund_journaled_amount); // 30k + 20k
        $this->assertEquals(6, $product->fresh()->stock); // 10 - 4(baseline) - 2(S2) + 1(manual) + 1(reconcile) = 6

        $this->assertSaleAccountingInvariants($sale);
        $this->assertPayoutMatchesBankLedger();

        // Pastikan total Revenue (4101), PPN (2102), dan HPP (5101) bersih untuk S2 adalah 0
        $returnIds = $sale->returns()->withoutGlobalScopes()->pluck('id')->all();
        $s2Journals = JournalEntry::withoutGlobalScopes()
            ->where(function ($q) use ($sale, $returnIds) {
                $q->where(fn ($sq) => $sq->where('journalable_type', Sale::class)->where('journalable_id', $sale->id))
                    ->orWhere(fn ($sq) => $sq->where('journalable_type', SaleReturn::class)->whereIn('journalable_id', $returnIds));
            })
            ->get();

        $acc4101 = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '4101')->firstOrFail();
        $acc2102 = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '2102')->firstOrFail();
        $acc5101 = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '5101')->firstOrFail();

        $this->assertEqualsWithDelta(0.0, (float) $s2Journals->where('account_id', $acc4101->id)->sum('credit') - (float) $s2Journals->where('account_id', $acc4101->id)->sum('debit'), 0.01);
        $this->assertEqualsWithDelta(0.0, (float) $s2Journals->where('account_id', $acc2102->id)->sum('credit') - (float) $s2Journals->where('account_id', $acc2102->id)->sum('debit'), 0.01);
        $this->assertEqualsWithDelta(0.0, (float) $s2Journals->where('account_id', $acc5101->id)->sum('debit') - (float) $s2Journals->where('account_id', $acc5101->id)->sum('credit'), 0.01);

        // Resolve kedua WAJIB ditolak 422
        $this->postJson("/api/v1/sales/{$sale->id}/resolve-reconciliation", [
            'action' => 'mark_refunded',
            'note' => 'Double resolve harus ditolak',
        ])->assertStatus(422);
    }

    #[Test]
    public function r7_scenarios_3_4_5_unbooked_late_settlement_accept_partial_mark_refunded_and_full_refund_reject(): void
    {
        $product = $this->createProduct('Matcha R7', 50000, 20000, 20);

        // --- Skenario 3: UNBOOKED late settlement tanpa refund -> accept_payment ---
        $lateAccept = $this->createSaleWithDetail($product, 1, 'POS-R7-S3', 'needs_reconciliation', 0);
        $lateAccept->update(['midtrans_transaction_id' => 'TX-R7-S3', 'gateway_refunded_amount' => 0]);

        $this->postJson("/api/v1/sales/{$lateAccept->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Late settlement terkonfirmasi masuk',
        ])->assertOk();

        $this->assertSame('paid', $lateAccept->fresh()->payment_status);
        $this->assertEquals(19, $product->fresh()->stock);
        $this->assertSaleAccountingInvariants($lateAccept);
        $this->assertPayoutMatchesBankLedger();

        // --- Skenario 3b: UNBOOKED late settlement + partial refund gateway (20.000 dari 50.000) -> accept_payment menjurnal penjualan + selisih refund 20.000 ---
        $latePartial = $this->createSaleWithDetail($product, 1, 'POS-R7-S3B', 'needs_reconciliation', 0);
        $latePartial->update(['midtrans_transaction_id' => 'TX-R7-S3B', 'gateway_refunded_amount' => 20000]);

        $this->postJson("/api/v1/sales/{$latePartial->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Late settlement dengan partial refund 20k',
        ])->assertOk();

        $latePartial->refresh();
        $this->assertSame('paid', $latePartial->payment_status);
        $this->assertEquals(20000.0, (float) $latePartial->gateway_refund_journaled_amount);
        $this->assertEquals(18, $product->fresh()->stock);
        $this->assertSaleAccountingInvariants($latePartial);
        $this->assertPayoutMatchesBankLedger();

        // --- Skenario 4: UNBOOKED late settlement -> mark_refunded (tanpa jurnal, tanpa ubah stok) ---
        $lateRefund = $this->createSaleWithDetail($product, 1, 'POS-R7-S4', 'needs_reconciliation', 0);
        $lateRefund->update(['midtrans_transaction_id' => 'TX-R7-S4', 'gateway_refunded_amount' => 50000]);

        $this->postJson("/api/v1/sales/{$lateRefund->id}/resolve-reconciliation", [
            'action' => 'mark_refunded',
            'note' => 'Sudah direfund langsung di Midtrans',
        ])->assertOk();

        $this->assertSame('refunded', $lateRefund->fresh()->payment_status);
        $this->assertEquals(18, $product->fresh()->stock);
        $this->assertSame(0, JournalEntry::withoutGlobalScopes()->where('journalable_type', Sale::class)->where('journalable_id', $lateRefund->id)->count());
        $this->assertPayoutMatchesBankLedger();

        // --- Skenario 5: Full refund gateway -> accept_payment DITOLAK 422 ---
        $fullRefundUnbooked = $this->createSaleWithDetail($product, 1, 'POS-R7-S5', 'needs_reconciliation', 0);
        $fullRefundUnbooked->update(['midtrans_transaction_id' => 'TX-R7-S5', 'gateway_refunded_amount' => 50000]);

        $res5 = $this->postJson("/api/v1/sales/{$fullRefundUnbooked->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Coba accept transaksi full refunded',
        ]);
        $res5->assertStatus(422);
        $this->assertStringContainsString('mark_refunded', (string) $res5->json('message'));
        $this->assertSame('needs_reconciliation', $fullRefundUnbooked->fresh()->payment_status);
        $this->assertEquals(18, $product->fresh()->stock);
        $this->assertSame(0, JournalEntry::withoutGlobalScopes()->where('journalable_type', Sale::class)->where('journalable_id', $fullRefundUnbooked->id)->count());
    }

    #[Test]
    public function r7_migration_backfills_gateway_refund_journaled_amount_from_existing_refund_journals_and_logs_unknown(): void
    {
        $product = $this->createProduct('Backfill R7', 50000, 20000, 10);
        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '1102')->firstOrFail();

        // Sale A: punya jurnal refund gateway Rp 35.000 pada Bank 1102 -> harus ter-backfill ke 35000
        $saleWithJournal = $this->createSaleWithDetail($product, 2, 'POS-BF-R7-A', 'paid', 0);
        DB::table('sales')->where('id', $saleWithJournal->id)->update([
            'gateway_refunded_amount' => 35000,
            'gateway_refund_journaled_amount' => 0,
        ]);
        JournalEntry::create([
            'store_id' => $this->store->id,
            'account_id' => $bankAccount->id,
            'date' => now(),
            'debit' => 0,
            'credit' => 35000,
            'description' => "Refund Parsial Midtrans Sale #{$saleWithJournal->id}",
            'journalable_type' => Sale::class,
            'journalable_id' => $saleWithJournal->id,
        ]);

        // Sale B: punya gateway_refunded_amount = 50.000 tanpa jurnal refund -> tetap 0 dan dicatat ke log migrasi
        $saleWithoutJournal = $this->createSaleWithDetail($product, 1, 'POS-BF-R7-B', 'needs_reconciliation', 0);
        DB::table('sales')->where('id', $saleWithoutJournal->id)->update([
            'gateway_refunded_amount' => 50000,
            'gateway_refund_journaled_amount' => 0,
        ]);

        Log::spy();
        $migration = require database_path('migrations/2026_12_14_000003_add_gateway_refund_journaled_amount_to_sales_table.php');
        $migration->up();

        $this->assertEquals(35000.0, (float) $saleWithJournal->fresh()->gateway_refund_journaled_amount);
        $this->assertEquals(0.0, (float) $saleWithoutJournal->fresh()->gateway_refund_journaled_amount);
        Log::shouldHaveReceived('info')->atLeast()->once();
    }

    #[Test]
    public function r8_reset_store_locks_store_and_checks_active_payouts_inside_transaction_and_deletes_sale_activity_logs(): void
    {
        $product = $this->createProduct('Produk R8', 50000, 20000, 10);
        $sale = $this->createSaleWithDetail($product, 1, 'POS-R8-1', 'paid', 0);

        // Pastikan activity_log untuk Sale tercatat (subject_type = Sale::class)
        if (Schema::hasTable('activity_log')) {
            $hasLogBefore = DB::table('activity_log')
                ->where('subject_type', Sale::class)
                ->where('subject_id', $sale->id)
                ->exists();
            if (!$hasLogBefore) {
                DB::table('activity_log')->insert([
                    'log_name' => 'Sale',
                    'description' => 'Manual seed sale activity',
                    'subject_type' => Sale::class,
                    'subject_id' => $sale->id,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
            $this->assertTrue(
                DB::table('activity_log')->where('subject_type', Sale::class)->where('subject_id', $sale->id)->exists()
            );
        }

        // 1. Bila ada payout pending -> reset ditolak 422, DAN pengecekan harus terjadi SETELAH Store di-lock di dalam DB::transaction
        $pendingPayout = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'amount' => 25000,
            'fee_amount' => 2500,
            'net_amount' => 22500,
            'bank_name' => 'BCA',
            'account_number' => '1234567890',
            'account_holder' => 'Owner R7',
            'status' => 'pending',
            'payout_type' => PayoutRequest::TYPE_PLATFORM_DEVELOPER,
        ]);

        $txEvents = [];
        DB::listen(function ($query) use (&$txEvents) {
            if (str_contains($query->sql, '"stores"') || str_contains($query->sql, '`stores`')) {
                $txEvents[] = ['table' => 'stores', 'txLevel' => DB::transactionLevel(), 'sql' => $query->sql];
            } elseif (str_contains($query->sql, '"payout_requests"') || str_contains($query->sql, '`payout_requests`')) {
                $txEvents[] = ['table' => 'payout_requests', 'txLevel' => DB::transactionLevel(), 'sql' => $query->sql];
            }
        });

        $txLevelBefore = DB::transactionLevel();
        $this->postJson('/api/v1/settings/reset-store', [
            'current_password' => 'OwnerR7Strong!',
            'mode' => 'transactions_only',
        ])->assertStatus(422);

        // Harus ada query stores di dalam nested DB::transaction (txLevel > txLevelBefore) SEBELUM query payout_requests!
        $storeIdx = null;
        $payoutIdx = null;
        foreach ($txEvents as $idx => $ev) {
            if ($ev['txLevel'] > $txLevelBefore && $ev['table'] === 'stores' && $storeIdx === null) {
                $storeIdx = $idx;
            }
            if ($ev['txLevel'] > $txLevelBefore && $ev['table'] === 'payout_requests' && $payoutIdx === null) {
                $payoutIdx = $idx;
            }
        }
        $this->assertNotNull($storeIdx, 'Store::lockForUpdate() harus dieksekusi di dalam DB::transaction.');
        $this->assertNotNull($payoutIdx, 'Pengecekan hasActivePayouts harus dieksekusi di dalam DB::transaction.');
        $this->assertLessThan($payoutIdx, $storeIdx, 'Store::lockForUpdate() harus terjadi SEBELUM pengecekan payout_requests.');

        // 2. Setelah payout selesai (completed), reset berhasil & activity_log Sale ikut terhapus
        $pendingPayout->update(['status' => 'completed']);

        $this->postJson('/api/v1/settings/reset-store', [
            'current_password' => 'OwnerR7Strong!',
            'mode' => 'transactions_only',
        ])->assertOk();

        $this->assertDatabaseMissing('sales', ['id' => $sale->id]);
        if (Schema::hasTable('activity_log')) {
            $this->assertFalse(
                DB::table('activity_log')
                    ->where('subject_type', Sale::class)
                    ->where('subject_id', $sale->id)
                    ->exists(),
                'activity_log milik Sale yang di-reset wajib ikut terhapus.'
            );
        }
    }

    #[Test]
    public function r9_sale_and_sale_return_lock_products_in_deterministic_ascending_id_order_and_set_return_store_id(): void
    {
        $prodLow = $this->createProduct('Produk Low ID', 20000, 10000, 20);
        $prodHigh = $this->createProduct('Produk High ID', 30000, 15000, 20);
        $this->assertLessThan($prodHigh->id, $prodLow->id);

        // 1. SaleController::store harus memakai ORDER BY id saat lockForUpdate Product::whereIn
        $saleProductSelectSql = null;
        DB::listen(function ($query) use (&$saleProductSelectSql) {
            $sqlLower = strtolower($query->sql);
            if (
                str_contains($sqlLower, 'from "products"')
                && str_contains($sqlLower, 'in (?, ?)')
            ) {
                $saleProductSelectSql = $sqlLower;
            }
        });

        $saleRes = $this->postJson('/api/v1/sales', [
            'payment_method_id' => $this->cashMethod->id,
            'details' => [
                ['product_id' => $prodHigh->id, 'quantity' => 2],
                ['product_id' => $prodLow->id, 'quantity' => 2],
            ],
        ])->assertCreated();

        $this->assertNotNull($saleProductSelectSql);
        $this->assertStringContainsString('order by "id" asc', $saleProductSelectSql);

        $saleId = (int) $saleRes->json('data.id');

        // 2. SaleReturnController::store harus mengurutkan details berdasarkan product_id ASC sebelum loop lock produk
        $lockedReturnProductIds = [];
        DB::listen(function ($query) use (&$lockedReturnProductIds) {
            $sqlLower = strtolower($query->sql);
            if (
                str_contains($sqlLower, 'from "products"')
                && str_contains($sqlLower, '"store_id" = ?')
                && str_contains($sqlLower, '"products"."id" = ?')
                && count($query->bindings) >= 2
            ) {
                $lockedReturnProductIds[] = (int) $query->bindings[1];
            }
        });

        $retRes = $this->postJson("/api/v1/sales/{$saleId}/returns", [
            'details' => [
                ['product_id' => $prodHigh->id, 'quantity' => 1],
                ['product_id' => $prodLow->id, 'quantity' => 1],
            ],
            'notes' => 'Retur urutan terbalik harus di-lock naik',
        ])->assertCreated();

        $this->assertGreaterThanOrEqual(2, count($lockedReturnProductIds));
        $this->assertSame($prodLow->id, $lockedReturnProductIds[0], 'Product ID lebih kecil wajib di-lock terlebih dahulu.');
        $this->assertSame($prodHigh->id, $lockedReturnProductIds[1], 'Product ID lebih besar wajib di-lock setelahnya.');

        $returnId = (int) $retRes->json('data.id');
        $this->assertSame($this->store->id, (int) DB::table('sale_returns')->where('id', $returnId)->value('store_id'));
    }

    #[Test]
    public function r10_request_payout_and_direct_custom_payout_defer_broadcast_via_after_commit(): void
    {
        \Illuminate\Support\Facades\Event::fake([\App\Events\StoreDataUpdated::class]);

        $product = $this->createProduct('Produk R10', 100000, 40000, 10);

        // Seed 1 transaksi platform_developer dan 1 transaksi store_custom yang paid + saldo Bank 1102
        $platformSale = $this->createSaleWithDetail($product, 1, 'POS-R10-PLAT', 'paid', 0);
        $platformSale->update([
            'gateway_type' => 'platform_developer',
            'mdr_fee_amount' => 700,
            'platform_fee_amount' => 300,
        ]);

        $customSale = $this->createSaleWithDetail($product, 1, 'POS-R10-CUST', 'paid', 0);
        $customSale->update([
            'gateway_type' => 'store_custom',
            'mdr_fee_amount' => 0,
            'platform_fee_amount' => 0,
        ]);

        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '1102')->firstOrFail();
        $revAccount = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '4101')->firstOrFail();
        JournalEntry::create([
            'store_id' => $this->store->id,
            'account_id' => $bankAccount->id,
            'date' => now(),
            'debit' => 199000,
            'credit' => 0,
            'description' => 'Seed Bank R10',
            'journalable_type' => Store::class,
            'journalable_id' => $this->store->id,
        ]);
        JournalEntry::create([
            'store_id' => $this->store->id,
            'account_id' => $revAccount->id,
            'date' => now(),
            'debit' => 0,
            'credit' => 199000,
            'description' => 'Seed Rev R10',
            'journalable_type' => Store::class,
            'journalable_id' => $this->store->id,
        ]);

        // 1. Jika transaksi luar di-rollback, DB::afterCommit WAJIB membatalkan broadcast (0 phantom event)
        DB::beginTransaction();
        $this->postJson('/api/v1/payouts/request', ['amount' => 50000])->assertCreated();
        $this->postJson('/api/v1/payouts/direct-custom', ['amount' => 50000])->assertOk();
        DB::rollBack();

        \Illuminate\Support\Facades\Event::assertNotDispatched(\App\Events\StoreDataUpdated::class);

        // 2. Jika transaksi benar-benar commit, kedua event (requested & disbursed) baru ditembak
        DB::beginTransaction();
        $this->postJson('/api/v1/payouts/request', ['amount' => 50000])->assertCreated();
        $this->postJson('/api/v1/payouts/direct-custom', ['amount' => 50000])->assertOk();
        \Illuminate\Support\Facades\Event::assertNotDispatched(\App\Events\StoreDataUpdated::class);
        DB::commit();

        \Illuminate\Support\Facades\Event::assertDispatchedTimes(\App\Events\StoreDataUpdated::class, 2);
    }
}
