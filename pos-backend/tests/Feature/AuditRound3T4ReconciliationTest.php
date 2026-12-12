<?php

namespace Tests\Feature;

use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\PayoutRequest;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T4ReconciliationTest extends TestCase
{
    use RefreshDatabase;

    protected Store $storeA;
    protected Store $storeB;
    protected User $developer;
    protected User $superadminA;
    protected User $superadminB;
    protected User $cashierA;
    protected PaymentMethod $qrisA;
    protected Product $productA;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->storeA = Store::first() ?? Store::create([
            'name' => 'Toko T4A',
            'slug' => 'toko-t4a',
            'code' => 'T4A01',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->storeA);

        $this->storeB = Store::create([
            'name' => 'Toko T4B',
            'slug' => 'toko-t4b',
            'code' => 'T4B01',
            'status' => 'active',
        ]);

        $this->developer = User::factory()->create([
            'store_id' => null,
            'username' => 'dev_t4',
            'email' => 'dev.t4@example.com',
            'password' => Hash::make('DevStrong123!'),
        ]);
        $this->developer->assignRole('Developer');

        $this->superadminA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'owner_t4a',
            'email' => 'owner.t4a@example.com',
            'password' => Hash::make('OwnerStrong1!'),
        ]);
        $this->superadminA->assignRole('Superadmin');

        $this->superadminB = User::factory()->create([
            'store_id' => $this->storeB->id,
            'username' => 'owner_t4b',
            'email' => 'owner.t4b@example.com',
            'password' => Hash::make('OwnerStrong2!'),
        ]);
        $this->superadminB->assignRole('Superadmin');

        $this->cashierA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'kasir_t4a',
            'email' => 'kasir.t4a@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashierA->assignRole('Kasir');

        $this->qrisA = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $this->productA = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Latte T4',
            'price' => 30000,
            'cost' => 12000,
            'stock' => 15,
        ]);
    }

    #[Test]
    public function developer_can_resolve_payout_to_completed_and_failed_while_blocking_double_resolve_and_wrong_role(): void
    {
        $payoutComplete = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->superadminA->id,
            'amount' => 100000,
            'fee_amount' => 2500,
            'net_amount' => 97500,
            'bank_name' => 'BCA',
            'account_number' => '1234567890',
            'account_holder' => 'Owner A',
            'status' => 'needs_reconciliation',
            'payout_type' => PayoutRequest::TYPE_PLATFORM_DEVELOPER,
        ]);

        // Role salah (Superadmin) ditolak 403
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutComplete->id}/resolve", [
                'resolution' => 'completed',
                'reference_note' => 'Manual verified',
            ])
            ->assertStatus(403);

        // Developer resolve -> completed + jurnal tercatat
        $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutComplete->id}/resolve", [
                'resolution' => 'completed',
                'reference_note' => 'Verified settled in IRIS dashboard Ref#IRIS-999',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'completed');

        $payoutComplete->refresh();
        $this->assertSame('completed', $payoutComplete->status);
        $this->assertEquals($this->developer->id, $payoutComplete->processed_by);
        $this->assertNotNull($payoutComplete->processed_at);
        $this->assertTrue(
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', PayoutRequest::class)
                ->where('journalable_id', $payoutComplete->id)
                ->exists()
        );

        // Double-resolve ditolak 422
        $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutComplete->id}/resolve", [
                'resolution' => 'failed',
                'reference_note' => 'Attempt second resolve',
            ])
            ->assertStatus(422);

        // Payout processing macet -> failed -> status rejected (saldo bebas & reset store tidak diblokir)
        $payoutFailed = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->superadminA->id,
            'amount' => 50000,
            'fee_amount' => 2500,
            'net_amount' => 47500,
            'bank_name' => 'BCA',
            'account_number' => '1234567890',
            'account_holder' => 'Owner A',
            'status' => 'processing',
            'payout_type' => PayoutRequest::TYPE_PLATFORM_DEVELOPER,
        ]);

        $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutFailed->id}/resolve", [
                'resolution' => 'failed',
                'reference_note' => 'Confirmed rejected by IRIS',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected');

        $this->assertSame('rejected', $payoutFailed->fresh()->status);
        $this->assertFalse(
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', PayoutRequest::class)
                ->where('journalable_id', $payoutFailed->id)
                ->exists()
        );
    }

    #[Test]
    public function superadmin_or_developer_can_resolve_sale_reconciliation_and_blocks_cashier_cross_tenant_and_double_resolve(): void
    {
        $saleAccept = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'payment_method_id' => $this->qrisA->id,
            'total_amount' => 60000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 60000,
            'payment_status' => 'needs_reconciliation',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-RECON-1',
        ]);
        SaleDetail::create([
            'sale_id' => $saleAccept->id,
            'product_id' => $this->productA->id,
            'quantity' => 2,
            'price_per_unit' => 30000,
            'subtotal' => 60000,
            'cost_per_unit' => 12000,
        ]);

        // Kasir ditolak 403
        $this->actingAs($this->cashierA, 'sanctum')
            ->postJson("/api/v1/sales/{$saleAccept->id}/resolve-reconciliation", [
                'action' => 'accept_payment',
                'note' => 'Coba resolve kasir',
            ])
            ->assertStatus(403);

        // Superadmin toko lain ditolak 404/403
        $crossTenantResp = $this->actingAs($this->superadminB, 'sanctum')
            ->postJson("/api/v1/sales/{$saleAccept->id}/resolve-reconciliation", [
                'action' => 'accept_payment',
                'note' => 'Cross tenant attempt',
            ]);
        $this->assertContains($crossTenantResp->status(), [403, 404]);

        // Superadmin Toko A -> accept_payment -> paid + potong stok + jurnal
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson("/api/v1/sales/{$saleAccept->id}/resolve-reconciliation", [
                'action' => 'accept_payment',
                'note' => 'Dana masuk di mutasi Midtrans, barang diserahkan ke pelanggan',
            ])
            ->assertOk()
            ->assertJsonPath('data.payment_status', 'paid');

        $this->assertSame('paid', $saleAccept->fresh()->payment_status);
        $this->assertEquals(13, (int) $this->productA->fresh()->stock);
        $this->assertTrue(
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', Sale::class)
                ->where('journalable_id', $saleAccept->id)
                ->exists()
        );

        // Double-resolve ditolak 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson("/api/v1/sales/{$saleAccept->id}/resolve-reconciliation", [
                'action' => 'mark_refunded',
                'note' => 'Double resolve attempt',
            ])
            ->assertStatus(422);

        // Developer -> mark_refunded tanpa potong stok
        $saleRefund = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'payment_method_id' => $this->qrisA->id,
            'total_amount' => 30000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 30000,
            'payment_status' => 'needs_reconciliation',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-RECON-2',
        ]);
        SaleDetail::create([
            'sale_id' => $saleRefund->id,
            'product_id' => $this->productA->id,
            'quantity' => 1,
            'price_per_unit' => 30000,
            'subtotal' => 30000,
            'cost_per_unit' => 12000,
        ]);

        $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/sales/{$saleRefund->id}/resolve-reconciliation", [
                'action' => 'mark_refunded',
                'note' => 'Dana dikembalikan manual via Midtrans dashboard',
            ])
            ->assertOk()
            ->assertJsonPath('data.payment_status', 'refunded');

        $this->assertSame('refunded', $saleRefund->fresh()->payment_status);
        $this->assertEquals(13, (int) $this->productA->fresh()->stock); // Stok tidak terpotong
        $this->assertFalse(
            StockMovement::withoutGlobalScopes()
                ->where('sourceable_type', Sale::class)
                ->where('sourceable_id', $saleRefund->id)
                ->exists()
        );
    }
}
