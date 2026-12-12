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
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T6FeeConsistencyTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;
    protected User $cashier;
    protected PaymentMethod $qrisMethod;
    protected Product $product;
    protected string $globalServerKey = 'Mid-server-T6-GLOBAL-KEY';

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T6',
            'slug' => 'toko-t6',
            'code' => 'TOKO6',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_t6',
            'email' => 'owner.t6@example.com',
            'password' => Hash::make('OwnerStrong6!'),
        ]);
        $this->superadmin->assignRole('Superadmin');

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_t6',
            'email' => 'kasir.t6@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Mocha T6',
            'price' => 100000,
            'cost' => 40000,
            'stock' => 10,
        ]);

        config([
            'midtrans.server_key' => $this->globalServerKey,
            'midtrans.is_production' => false,
        ]);
    }

    #[Test]
    public function fees_are_snapshotted_on_settlement_consistent_between_ledger_and_payout_and_unaffected_by_later_rate_changes(): void
    {
        // Set tarif saat transaksi terjadi: MDR 0.7%, Platform 0.3% (total 1% dari 100.000 = 1.000)
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_mdr_percent'],
            ['value' => '0.7']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'platform_fee_percent'],
            ['value' => '0.3']
        );

        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-T6-SNAP-1',
        ]);
        SaleDetail::create([
            'sale_id' => $sale->id,
            'product_id' => $this->product->id,
            'quantity' => 1,
            'price_per_unit' => 100000,
            'subtotal' => 100000,
            'cost_per_unit' => 40000,
        ]);

        Http::fake([
            'https://api.sandbox.midtrans.com/v2/POS-T6-SNAP-1/status' => Http::response([
                'status_code' => '200',
                'order_id' => 'POS-T6-SNAP-1',
                'gross_amount' => '100000.00',
                'transaction_status' => 'settlement',
                'transaction_id' => 'TRX-T6-1',
                'payment_type' => 'qris',
            ], 200),
        ]);

        $sig = hash('sha512', 'POS-T6-SNAP-1' . '200' . '100000.00' . $this->globalServerKey);
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-T6-SNAP-1',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'signature_key' => $sig,
            'transaction_status' => 'settlement',
            'transaction_id' => 'TRX-T6-1',
            'payment_type' => 'qris',
        ])->assertOk();

        $sale->refresh();
        $this->assertEquals(700.0, (float) $sale->mdr_fee_amount);
        $this->assertEquals(300.0, (float) $sale->platform_fee_amount);

        // Cek jurnal Bank 1102 = 99.000 dan Biaya 5102 = 1.000
        $bankAcc = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '1102')->firstOrFail();
        $feeAcc = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '5102')->firstOrFail();
        $this->assertEquals(99000.0, (float) JournalEntry::withoutGlobalScopes()->where('journalable_type', Sale::class)->where('journalable_id', $sale->id)->where('account_id', $bankAcc->id)->sum('debit'));
        $this->assertEquals(1000.0, (float) JournalEntry::withoutGlobalScopes()->where('journalable_type', Sale::class)->where('journalable_id', $sale->id)->where('account_id', $feeAcc->id)->sum('debit'));

        // Sekarang ubah tarif platform setelah transaksi lunas -> saldo transaksi lama TIDAK boleh berubah!
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'midtrans_mdr_percent'],
            ['value' => '2.5']
        );
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'platform_fee_percent'],
            ['value' => '2.5']
        );

        $summary = $this->actingAs($this->superadmin, 'sanctum')
            ->getJson('/api/v1/payouts/summary')
            ->assertOk();

        $this->assertEquals(700.0, (float) $summary->json('financials.mdr_fee_total'));
        $this->assertEquals(300.0, (float) $summary->json('financials.platform_fee_total'));
        $this->assertEquals(99000.0, (float) $summary->json('financials.available_balance'));
    }

    #[Test]
    public function backfill_fees_command_supports_dry_run_and_backfills_legacy_sales_once(): void
    {
        $legacySale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 200000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 200000,
            'payment_status' => 'paid',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-LEGACY-T6',
            'midtrans_transaction_id' => 'TRX-LEGACY-T6',
        ]);

        // Dry-run tidak mengubah DB
        $exitDry = Artisan::call('sales:backfill-fees', ['--dry-run' => true]);
        $this->assertEquals(0, $exitDry);
        $this->assertNull($legacySale->fresh()->mdr_fee_amount);

        // Run asli mengisi fee default (0.7% = 1400, 0.3% = 600)
        $exitReal = Artisan::call('sales:backfill-fees');
        $this->assertEquals(0, $exitReal);
        $legacySale->refresh();
        $this->assertEquals(1400.0, (float) $legacySale->mdr_fee_amount);
        $this->assertEquals(600.0, (float) $legacySale->platform_fee_amount);
    }
}
