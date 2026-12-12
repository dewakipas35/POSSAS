<?php

namespace Tests\Feature;

use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T9PasswordPolicyTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $developer;
    protected User $superadmin;
    protected User $cashier;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T9',
            'slug' => 'toko-t9',
            'code' => 'TOKO9',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->developer = User::factory()->create([
            'store_id' => null,
            'username' => 'dev_t9',
            'email' => 'dev.t9@example.com',
            'password' => Hash::make('DevStrong9!'),
        ]);
        $this->developer->assignRole('Developer');

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_t9',
            'email' => 'owner.t9@example.com',
            'password' => Hash::make('OwnerStrong9!'),
        ]);
        $this->superadmin->assignRole('Superadmin');

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_t9',
            'email' => 'kasir.t9@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');
    }

    #[Test]
    public function store_registration_rejects_6_char_password_and_accepts_8_char_password(): void
    {
        $this->postJson('/api/v1/register-store/request-otp', [
            'store_name' => 'Toko Baru 9',
            'owner_name' => 'Pemilik 9',
            'email' => 'baru9@example.com',
            'password' => '123456',
            'phone' => '081234567890',
            'verification_method' => 'email',
        ])->assertStatus(422)
            ->assertJsonValidationErrors('password');

        $this->postJson('/api/v1/register-store/request-otp', [
            'store_name' => 'Toko Baru 9',
            'owner_name' => 'Pemilik 9',
            'email' => 'baru9@example.com',
            'password' => '12345678',
            'phone' => '081234567890',
            'verification_method' => 'email',
        ])->assertOk();
    }

    #[Test]
    public function developer_store_create_and_update_enforce_8_char_minimum_password(): void
    {
        $this->actingAs($this->developer, 'sanctum')
            ->postJson('/api/v1/developer/stores', [
                'store_name' => 'Toko Dev 9',
                'owner_name' => 'Owner Dev 9',
                'owner_email' => 'owner.dev9@example.com',
                'password' => '123456',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('password');

        $this->actingAs($this->developer, 'sanctum')
            ->putJson("/api/v1/developer/stores/{$this->store->id}", [
                'password' => '123456',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('password');

        $this->actingAs($this->developer, 'sanctum')
            ->putJson("/api/v1/developer/stores/{$this->store->id}", [
                'password' => '12345678',
            ])
            ->assertOk();
    }

    #[Test]
    public function reset_password_rejects_6_chars_for_superadmin_and_accepts_6_chars_for_cashier(): void
    {
        // Setup OTP untuk Superadmin
        Cache::put('reset_token_tok_admin', $this->superadmin->email, 900);
        Cache::put("reset_otp_{$this->superadmin->email}", '111222', 900);

        $this->postJson('/api/v1/auth/reset-password', [
            'reset_token' => 'tok_admin',
            'otp' => '111222',
            'password' => '123456',
            'password_confirmation' => '123456',
        ])->assertStatus(422)
            ->assertJsonValidationErrors('password');

        // Setup OTP untuk Kasir -> 6 karakter diterima
        Cache::put('reset_token_tok_cashier', $this->cashier->email, 900);
        Cache::put("reset_otp_{$this->cashier->email}", '333444', 900);

        $this->postJson('/api/v1/auth/reset-password', [
            'reset_token' => 'tok_cashier',
            'otp' => '333444',
            'password' => '654321',
            'password_confirmation' => '654321',
        ])->assertOk();
    }
}
