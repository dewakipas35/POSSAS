<?php

namespace Tests\Feature;

use App\Models\Store;
use App\Models\User;
use App\Services\OtpVerificationService;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T10OtpAndPreflightTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T10',
            'slug' => 'toko-t10',
            'code' => 'TOK10',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_t10_unique',
            'email' => 'owner.t10@example.com',
            'phone' => '081299990010',
            'password' => Hash::make('OwnerStrong10!'),
        ]);
        $this->superadmin->assignRole('Superadmin');
    }

    #[Test]
    public function verify_and_reset_reject_requests_without_reset_token(): void
    {
        Cache::put("reset_otp_{$this->superadmin->email}", '123456', 900);

        $this->postJson('/api/v1/auth/verify-reset-otp', [
            'email' => $this->superadmin->email,
            'otp' => '123456',
        ])->assertStatus(422)
            ->assertJsonValidationErrors('reset_token');

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => $this->superadmin->email,
            'otp' => '123456',
            'password' => 'NewStrongPass10',
            'password_confirmation' => 'NewStrongPass10',
        ])->assertStatus(422)
            ->assertJsonValidationErrors('reset_token');
    }

    #[Test]
    public function burning_attempts_on_token_a_does_not_lock_token_b(): void
    {
        // Terbitkan 2 token berbeda untuk akun yang sama
        $resA = $this->postJson('/api/v1/auth/forgot-password', [
            'identifier' => $this->superadmin->email,
        ])->assertOk();
        $tokenA = $resA->json('reset_token');

        $resB = $this->postJson('/api/v1/auth/forgot-password', [
            'identifier' => $this->superadmin->email,
        ])->assertOk();
        $tokenB = $resB->json('reset_token');
        $otpB = Cache::get("reset_token_otp_{$tokenB}") ?? Cache::get("reset_otp_{$this->superadmin->email}");

        // Bakar 5 percobaan gagal pada Token A
        for ($i = 0; $i < 4; $i++) {
            $this->postJson('/api/v1/auth/verify-reset-otp', [
                'reset_token' => $tokenA,
                'otp' => '000000',
            ])->assertStatus(422);
        }
        $this->postJson('/api/v1/auth/verify-reset-otp', [
            'reset_token' => $tokenA,
            'otp' => '000000',
        ])->assertStatus(429);

        // Token B harus TETAP valid dan tidak ikut terkunci
        $this->postJson('/api/v1/auth/verify-reset-otp', [
            'reset_token' => $tokenB,
            'otp' => $otpB,
        ])->assertOk()
            ->assertJsonPath('valid', true);
    }

    #[Test]
    public function per_account_otp_rate_limit_caps_at_3_requests_per_15_minutes_and_username_is_ignored(): void
    {
        $sendCalls = 0;
        $mock = $this->partialMock(OtpVerificationService::class, function ($m) use (&$sendCalls) {
            $m->shouldReceive('sendOtpToContact')->andReturnUsing(function () use (&$sendCalls) {
                $sendCalls++;
                return true;
            });
        });
        $this->app->instance(OtpVerificationService::class, $mock);

        // Username tidak boleh memicu pengiriman OTP (tetap respons generik 200)
        $this->postJson('/api/v1/auth/forgot-password', [
            'identifier' => 'owner_t10_unique',
        ])->assertOk();
        $this->assertEquals(0, $sendCalls);

        // 3 permintaan pertama dengan email memicu kirim OTP, permintaan ke-4 tetap 200 generik tapi tidak mengirim lagi
        for ($i = 1; $i <= 4; $i++) {
            $this->postJson('/api/v1/auth/forgot-password', [
                'identifier' => $this->superadmin->email,
            ])->assertOk();
        }
        $this->assertEquals(3, $sendCalls);
    }

    #[Test]
    public function app_preflight_command_fails_on_unsafe_config_and_passes_when_safe(): void
    {
        // Unsafe: MAIL_MAILER=log, Midtrans key kosong, CORS localhost saat APP_URL https
        config([
            'app.debug' => true,
            'app.url' => 'https://pos.example.com',
            'mail.default' => 'log',
            'midtrans.server_key' => '',
            'cors.allowed_origins' => ['http://localhost:5173'],
        ]);

        $failExit = Artisan::call('app:preflight');
        $this->assertNotEquals(0, $failExit);

        // Safe production config
        config([
            'app.debug' => false,
            'app.url' => 'https://pos.example.com',
            'mail.default' => 'smtp',
            'midtrans.server_key' => 'Mid-server-REAL-KEY-123',
            'cors.allowed_origins' => ['https://pos.example.com'],
        ]);

        $passExit = Artisan::call('app:preflight');
        $this->assertEquals(0, $passExit);
    }
}
