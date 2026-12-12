<?php

namespace Tests\Feature;

use App\Models\PaymentMethod;
use App\Models\Sale;
use App\Models\Store;
use App\Models\User;
use App\Models\Voucher;
use App\Services\StoreInitializerService;
use Carbon\Carbon;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound4R5OrphanGatewaySalesTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $cashier;
    protected PaymentMethod $qrisMethod;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko R5',
            'slug' => 'toko-r5',
            'code' => 'TOKR5',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_r5',
            'email' => 'kasir.r5@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');

        $this->qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $this->store->id)
            ->where('is_gateway', true)
            ->firstOrFail();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    #[Test]
    public function command_cancels_only_old_orphan_gateway_sales_without_token_and_frees_voucher(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-06-01 12:00:00'));

        $voucher = Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => 'ORPHAN1',
            'type' => 'fixed',
            'value' => 5000,
            'max_uses' => 1,
            'is_active' => true,
        ]);

        // 1. Orphan > 10 menit tanpa snap token + mengikat voucher max_uses=1 -> HARUS dibatalkan
        $orphanSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'voucher_code' => $voucher->code,
            'total_amount' => 50000,
            'discount_amount' => 5000,
            'tax_amount' => 0,
            'final_amount' => 45000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-ORPHAN-1',
            'midtrans_snap_token' => null,
        ]);
        DB::table('sales')->where('id', $orphanSale->id)->update(['created_at' => now()->subMinutes(15)]);

        // 2. Masih baru (3 menit) tanpa token -> JANGAN dibatalkan
        $freshSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 30000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 30000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-FRESH-1',
            'midtrans_snap_token' => null,
        ]);
        DB::table('sales')->where('id', $freshSale->id)->update(['created_at' => now()->subMinutes(3)]);

        // 3. Sudah lama (20 menit) TETAPI sudah punya snap token -> LEWATI (masih menunggu bayar/expire Midtrans)
        $withTokenSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $this->qrisMethod->id,
            'total_amount' => 40000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 40000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-TOKEN-1',
            'midtrans_snap_token' => 'SNAP-VALID-TOKEN-999',
        ]);
        DB::table('sales')->where('id', $withTokenSale->id)->update(['created_at' => now()->subMinutes(20)]);

        // Sebelum command: voucher ORPHAN1 terpakai oleh orphanSale -> checkVoucher menolak (422)
        $this->actingAs($this->cashier, 'sanctum')
            ->getJson("/api/v1/vouchers/check/{$voucher->code}?total_amount=50000")
            ->assertStatus(422);

        // Jalankan command pembersih
        $exit = Artisan::call('sales:cancel-orphan-gateway-sales');
        $this->assertSame(0, $exit);

        $this->assertSame('cancelled', $orphanSale->fresh()->payment_status);
        $this->assertSame('pending', $freshSale->fresh()->payment_status);
        $this->assertSame('pending', $withTokenSale->fresh()->payment_status);

        // Sesudah command: voucher ORPHAN1 otomatis bebas kembali!
        $this->actingAs($this->cashier, 'sanctum')
            ->getJson("/api/v1/vouchers/check/{$voucher->code}?total_amount=50000")
            ->assertOk();
    }

    #[Test]
    public function cancel_orphan_gateway_sales_is_scheduled_every_five_minutes(): void
    {
        $events = app(Schedule::class)->events();
        $found = collect($events)->first(fn ($event) => str_contains((string) $event->command, 'sales:cancel-orphan-gateway-sales'));

        $this->assertNotNull($found, 'Command sales:cancel-orphan-gateway-sales harus terjadwal di routes/console.php');
        $this->assertSame('*/5 * * * *', $found->expression);
    }
}
