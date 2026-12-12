<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\JournalEntry;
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

class AuditRound4MerchantBearsRefundFeeTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;
    protected User $cashier;
    protected PaymentMethod $qrisMethod;
    protected Product $product;
    protected string $globalServerKey = 'Mid-server-MERCHANT-FEE-KEY';

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko Refund MDR',
            'slug' => 'toko-refund-mdr',
            'code' => 'TOKMDR',
            'status' => 'active',
        ]);
        $this->store->update([
            'payout_bank_name' => 'BCA',
            'payout_account_number' => '1234567890',
            'payout_account_holder' => 'Owner MDR',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'midtrans_mdr_percent'], ['value' => '0.7']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_fee_percent'], ['value' => '0.3']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_min_payout'], ['value' => '50000']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_payout_fee'], ['value' => '2500']);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_mdr',
            'email' => 'owner.mdr@example.com',
            'password' => Hash::make('OwnerStrong9!'),
        ]);
        $this->superadmin->assignRole('Superadmin');

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_mdr',
            'email' => 'kasir.mdr@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Latte MDR',
            'price' => 100000,
            'cost' => 40000,
            'stock' => 20,
        ]);

        config([
            'midtrans.server_key' => $this->globalServerKey,
            'midtrans.is_production' => false,
        ]);
    }

    private function createAndSettle(string $orderId, int $qty): Sale
    {
        $total = $qty * 100000;
        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => $total,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => $total,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => $orderId,
        ]);

        SaleDetail::create([
            'sale_id' => $sale->id,
            'product_id' => $this->product->id,
            'quantity' => $qty,
            'price_per_unit' => 100000,
            'subtotal' => $total,
            'cost_per_unit' => 40000,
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
    public function merchant_bears_mdr_and_platform_fee_on_full_refund_matching_bank_ledger_exactly(): void
    {
        // Sale #1: Rp 200.000 paid -> MDR 1.400 + Platform 600 = 2.000 -> Bank 1102 +198.000
        $this->createAndSettle('POS-MDR-KEEP', 2);

        // Sale #2: Rp 100.000 paid -> MDR 700 + Platform 300 = 1.000 -> Bank 1102 +99.000
        $refundedSale = $this->createAndSettle('POS-MDR-REFUND', 1);

        // Refund penuh Sale #2 -> Bank 1102 -100.000 (net Bank 1102 = 197.000; Biaya 5102 = 3.000)
        $sig = hash('sha512', 'POS-MDR-REFUND' . '200' . '100000.00' . $this->globalServerKey);
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-MDR-REFUND',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'signature_key' => $sig,
            'transaction_status' => 'refund',
            'refund_amount' => '100000.00',
            'transaction_id' => 'TRX-POS-MDR-REFUND',
            'payment_type' => 'qris',
        ])->assertOk();

        $this->assertSame('refunded', $refundedSale->fresh()->payment_status);

        // Tambahkan 1 sale unbooked needs_reconciliation yang ditutup mark_refunded (tanpa jurnal & tanpa snapshot fee)
        // -> TIDAK boleh membebani toko dengan biaya MDR tambahan
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 500000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 500000,
            'payment_status' => 'refunded',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-MDR-UNBOOKED',
            'midtrans_transaction_id' => 'TRX-UNBOOKED',
            'mdr_fee_amount' => null,
            'platform_fee_amount' => null,
        ]);

        // Hitung saldo Bank 1102 di Buku Besar toko: 198.000 + 99.000 - 100.000 = 197.000
        $bankAccount = Account::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('code', '1102')
            ->firstOrFail();
        $ledgerBankBalance = round(
            (float) JournalEntry::withoutGlobalScopes()->where('account_id', $bankAccount->id)->sum('debit')
            - (float) JournalEntry::withoutGlobalScopes()->where('account_id', $bankAccount->id)->sum('credit'),
            2
        );
        $this->assertEquals(197000.0, $ledgerBankBalance);

        // Saldo Payout HARUS sama persis dengan Buku Besar (197.000), bukan 198.000!
        $summary = $this->actingAs($this->superadmin, 'sanctum')
            ->getJson('/api/v1/payouts/summary')
            ->assertOk();

        $this->assertEquals(2100.0, (float) $summary->json('financials.mdr_fee_total'));
        $this->assertEquals(900.0, (float) $summary->json('financials.platform_fee_total'));
        $this->assertEquals(197000.0, (float) $summary->json('financials.net_qris_earned'));
        $this->assertEquals($ledgerBankBalance, (float) $summary->json('financials.available_balance'));

        // Request payout 198.000 WAJIB ditolak (422) karena fee Rp 1.000 dari refund ditanggung toko
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/payouts/request', ['amount' => 198000])
            ->assertStatus(422);

        // Request payout 197.000 WAJIB diterima (201)
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/payouts/request', ['amount' => 197000])
            ->assertStatus(201);
    }
}
