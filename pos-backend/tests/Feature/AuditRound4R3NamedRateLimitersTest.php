<?php

namespace Tests\Feature;

use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound4R3NamedRateLimitersTest extends TestCase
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
            'name' => 'Toko R3',
            'slug' => 'toko-r3',
            'code' => 'TOKR3',
            'status' => 'active',
        ]);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_r3',
            'email' => 'owner.r3@example.com',
            'phone' => '081234560003',
            'password' => Hash::make('OwnerStrong3!'),
        ]);
        $this->superadmin->assignRole('Superadmin');
    }

    #[Test]
    public function normal_4_step_store_registration_flow_within_a_minute_never_hits_429(): void
    {
        $ip = ['REMOTE_ADDR' => '10.30.0.1'];

        // Langkah 1: user mengecek ketersediaan beberapa kali (mis. 4x saat mengetik email/HP)
        for ($i = 1; $i <= 4; $i++) {
            $this->withServerVariables($ip)
                ->postJson('/api/v1/register-store/check-availability', [
                    'email' => "calon{$i}.r3@example.com",
                    'phone' => "08120000100{$i}",
                ])
                ->assertOk();
        }

        // Langkah 2: minta OTP registrasi (tidak boleh kena 429 karena bucket check-availability terpisah)
        $reqRes = $this->withServerVariables($ip)
            ->postJson('/api/v1/register-store/request-otp', [
                'store_name' => 'Toko Baru R3',
                'owner_name' => 'Pemilik R3',
                'email' => 'pemilik.r3@example.com',
                'password' => 'StrongPass33!',
                'phone' => '081200009999',
                'verification_method' => 'email',
            ]);
        $reqRes->assertOk();

        $regKey = (string) $reqRes->json('registration_key');
        $this->assertNotEmpty($regKey);

        // Langkah 3: coba resend-otp (cooldown 60 dtk -> 429 dari cooldown, hapus cooldown untuk uji throttle)
        Cache::forget("reg_cooldown_{$regKey}");
        $this->withServerVariables($ip)
            ->postJson('/api/v1/register-store/resend-otp', [
                'registration_key' => $regKey,
                'method' => 'email',
            ])
            ->assertOk();

        // Langkah 4: verifikasi OTP yang benar (tidak boleh kena 429 dari bucket langkah sebelumnya)
        $otp = (string) Cache::get("reg_otp_{$regKey}");
        $this->assertNotEmpty($otp);

        $this->withServerVariables($ip)
            ->postJson('/api/v1/register-store/verify-otp', [
                'registration_key' => $regKey,
                'otp' => $otp,
            ])
            ->assertStatus(201);
    }

    #[Test]
    public function exhausting_chatbot_rate_limiter_does_not_affect_request_contact_otp(): void
    {
        config(['services.gemini.api_key' => '']);
        Http::fake();

        // Habiskan kuota chatbot (20/menit) sampai request ke-21 mendapat 429
        for ($i = 1; $i <= 20; $i++) {
            $res = $this->actingAs($this->superadmin, 'sanctum')
                ->postJson('/api/v1/chatbot', ['message' => "Halo {$i}"]);
            $this->assertNotEquals(429, $res->status(), "Chatbot request #{$i} seharusnya belum kena 429");
        }

        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/chatbot', ['message' => 'Halo 21'])
            ->assertStatus(429);

        // Endpoint request-contact-otp HARUS punya bucket terpisah -> tetap 200, bukan 429!
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/users/request-contact-otp')
            ->assertOk();
    }
}
