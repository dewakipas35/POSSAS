<?php

namespace Tests\Feature;

use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T8AuthThrottleAndExpiryTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $cashierA;
    protected User $cashierB;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T8',
            'slug' => 'toko-t8',
            'code' => 'TOKO8',
            'status' => 'active',
        ]);
        $this->store->update(['code' => 'TOKO8']);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->cashierA = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_a8',
            'email' => 'kasir.a8@example.com',
            'password' => Hash::make('KasirA123'),
        ]);
        $this->cashierA->assignRole('Kasir');

        $this->cashierB = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_b8',
            'email' => 'kasir.b8@example.com',
            'password' => Hash::make('KasirB123'),
        ]);
        $this->cashierB->assignRole('Kasir');
    }

    #[Test]
    public function login_returns_expires_at_and_per_identifier_throttle_does_not_lock_other_cashier_on_same_ip(): void
    {
        // Kasir A gagal login 5 kali dari IP yang sama
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/login', [
                'store_code' => 'TOKO8',
                'username' => 'kasir_a8',
                'password' => 'WrongPass!',
            ])->assertStatus(401);
        }

        // Percobaan ke-6 untuk Kasir A wajib terkena 429 + header Retry-After
        $lockedResp = $this->postJson('/api/v1/login', [
            'store_code' => 'TOKO8',
            'username' => 'kasir_a8',
            'password' => 'WrongPass!',
        ]);
        $lockedResp->assertStatus(429);
        $this->assertNotNull($lockedResp->headers->get('Retry-After'));

        // Kasir B dari IP yang SAMA tetap dapat login dengan sukses dan menerima expires_at
        $okResp = $this->postJson('/api/v1/login', [
            'store_code' => 'TOKO8',
            'username' => 'kasir_b8',
            'password' => 'KasirB123',
        ]);
        $okResp->assertOk();
        $this->assertNotEmpty($okResp->json('access_token'));
        $this->assertNotEmpty($okResp->json('expires_at'));
    }

    #[Test]
    public function sanctum_prune_expired_command_is_scheduled(): void
    {
        $schedule = app(Schedule::class);
        $events = collect($schedule->events())->map(fn ($e) => $e->command ?? '');

        $hasPrune = $events->contains(fn ($cmd) => str_contains($cmd, 'sanctum:prune-expired'));
        $this->assertTrue($hasPrune, 'sanctum:prune-expired harus dijadwalkan di routes/console.php');
    }
}
