<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Product;
use App\Models\ProductPlanning;
use App\Models\StockAdjustment;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\Supplier;
use App\Models\User;
use App\Services\OtpVerificationService;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound5Wave1SecurityTest extends TestCase
{
    use RefreshDatabase;

    protected Store $storeA;
    protected Store $storeB;
    protected User $developer;
    protected User $superadminA;
    protected User $superadminA2;
    protected User $cashierA;
    protected User $superadminB;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->storeA = Store::first() ?? Store::create([
            'name' => 'Toko Wave1 A',
            'slug' => 'toko-wave1-a',
            'code' => 'W1A01',
            'status' => 'active',
        ]);
        $this->storeA->update([
            'name' => 'Toko Wave1 A',
            'slug' => 'toko-wave1-a',
            'code' => 'W1A01',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->storeA);

        $this->storeB = Store::create([
            'name' => 'Toko Wave1 B',
            'slug' => 'toko-wave1-b',
            'code' => 'W1B02',
            'status' => 'active',
        ]);

        // Seed minimal Store B accounts directly (avoiding SQLite legacy expense_categories unique index quirk)
        foreach ([
            ['code' => '1101', 'name' => 'Kas Tunai B', 'type' => 'Aset', 'is_cash_account' => true, 'is_system' => true],
            ['code' => '2101', 'name' => 'Hutang B', 'type' => 'Liabilitas', 'is_cash_account' => false, 'is_system' => true],
            ['code' => '3102', 'name' => 'Laba Ditahan B', 'type' => 'Ekuitas', 'is_cash_account' => false, 'is_system' => true],
            ['code' => '4101', 'name' => 'Pendapatan B', 'type' => 'Pendapatan', 'is_cash_account' => false, 'is_system' => true],
        ] as $acc) {
            Account::withoutGlobalScopes()->create(array_merge($acc, ['store_id' => $this->storeB->id]));
        }

        $this->developer = User::factory()->create([
            'store_id' => null,
            'username' => 'dev_w1',
            'email' => 'dev.w1@example.com',
            'password' => Hash::make('DevStrong123!'),
        ]);
        $this->developer->assignRole('Developer');

        $this->superadminA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'owner_w1a',
            'email' => 'owner.w1a@example.com',
            'phone' => '081211110001',
            'password' => Hash::make('OwnerStrong1!'),
        ]);
        $this->superadminA->assignRole('Superadmin');

        $this->superadminA2 = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'owner_w1a2',
            'email' => 'owner.w1a2@example.com',
            'phone' => '081211110002',
            'password' => Hash::make('OwnerStrong2!'),
        ]);
        $this->superadminA2->assignRole('Superadmin');

        $this->cashierA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'kasir_shared',
            'email' => 'kasir.w1a@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashierA->assignRole('Kasir');

        $this->superadminB = User::factory()->create([
            'store_id' => $this->storeB->id,
            'username' => 'owner_w1b',
            'email' => 'owner.w1b@example.com',
            'phone' => '081222220001',
            'password' => Hash::make('OwnerStrongB!'),
        ]);
        $this->superadminB->assignRole('Superadmin');
    }

    #[Test]
    public function soft_deleted_user_cannot_login_or_reset_password_and_destroy_revokes_tokens(): void
    {
        // Buat token Sanctum untuk kasir A lalu hapus via DELETE /users/{id}
        $this->cashierA->createToken('kasir-device');
        $this->assertEquals(1, $this->cashierA->tokens()->count());

        $this->actingAs($this->superadminA, 'sanctum')
            ->deleteJson("/api/v1/users/{$this->cashierA->id}")
            ->assertNoContent();

        $this->assertEquals(0, $this->cashierA->tokens()->count());
        $this->assertSoftDeleted('users', ['id' => $this->cashierA->id]);

        // 1. Karyawan yang sudah soft-deleted TIDAK BOLEH bisa login (mode kasir & mode email/username)
        $this->postJson('/api/v1/login', [
            'store_code' => 'W1A01',
            'username' => 'kasir_shared',
            'password' => 'Kasir123',
        ])->assertStatus(401);

        $this->postJson('/api/v1/login', [
            'email' => 'kasir.w1a@example.com',
            'password' => 'Kasir123',
        ])->assertStatus(401);

        // 2. Karyawan soft-deleted TIDAK BOLEH memicu pengiriman OTP reset password
        $sent = 0;
        $mock = $this->partialMock(OtpVerificationService::class, function ($m) use (&$sent) {
            $m->shouldReceive('sendOtpToContact')->andReturnUsing(function () use (&$sent) {
                $sent++;
                return true;
            });
        });
        $this->app->instance(OtpVerificationService::class, $mock);

        $this->postJson('/api/v1/auth/forgot-password', [
            'identifier' => 'kasir.w1a@example.com',
        ])->assertOk();
        $this->assertSame(0, $sent);

        // 3. User aktif di Toko B dengan username sama ('kasir_shared') TIDAK terblokir oleh soft-deleted Toko A
        $cashierB = User::factory()->create([
            'store_id' => $this->storeB->id,
            'username' => 'kasir_shared',
            'email' => 'kasir.w1b@example.com',
            'password' => Hash::make('KasirB123'),
        ]);
        $cashierB->assignRole('Kasir');

        $this->postJson('/api/v1/login', [
            'username' => 'kasir_shared',
            'password' => 'KasirB123',
        ])->assertOk()
            ->assertJsonPath('user.id', $cashierB->id);
    }

    #[Test]
    public function suspended_store_users_are_blocked_from_login(): void
    {
        $this->storeB->update(['status' => 'inactive']);

        $this->postJson('/api/v1/login', [
            'email' => 'owner.w1b@example.com',
            'password' => 'OwnerStrongB!',
        ])->assertStatus(403);

        $this->postJson('/api/v1/login', [
            'store_code' => 'W1B02',
            'username' => 'owner_w1b',
            'password' => 'OwnerStrongB!',
        ])->assertStatus(403);
    }

    #[Test]
    public function completing_password_reset_invalidates_all_earlier_reset_tokens_for_the_same_account(): void
    {
        $res1 = $this->postJson('/api/v1/auth/forgot-password', [
            'identifier' => $this->superadminA->email,
        ])->assertOk();
        $token1 = (string) $res1->json('reset_token');
        $otp1 = (string) Cache::get("reset_token_otp_{$token1}");

        $res2 = $this->postJson('/api/v1/auth/forgot-password', [
            'identifier' => $this->superadminA->email,
        ])->assertOk();
        $token2 = (string) $res2->json('reset_token');
        $otp2 = (string) Cache::get("reset_token_otp_{$token2}");

        $this->assertNotEmpty($otp1);
        $this->assertNotEmpty($otp2);

        // Selesaikan reset dengan Token 2 -> sukses
        $this->postJson('/api/v1/auth/reset-password', [
            'reset_token' => $token2,
            'otp' => $otp2,
            'password' => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ])->assertOk();

        // Replay dengan Token 1 + OTP 1 WAJIB ditolak 422!
        $this->postJson('/api/v1/auth/reset-password', [
            'reset_token' => $token1,
            'otp' => $otp1,
            'password' => 'AttackerPass999!',
            'password_confirmation' => 'AttackerPass999!',
        ])->assertStatus(422);

        $this->assertTrue(Hash::check('NewPassword123!', $this->superadminA->fresh()->password));
    }

    #[Test]
    public function stock_history_blocks_cross_tenant_idor_and_enforces_store_scope(): void
    {
        $productA = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Kopi Rahasia A',
            'price' => 25000,
            'cost' => 10000,
            'stock' => 10,
        ]);

        $adj = StockAdjustment::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'product_id' => $productA->id,
            'user_id' => $this->superadminA->id,
            'previous_stock' => 0,
            'new_stock' => 10,
            'notes' => 'Catatan internal rahasia Toko A',
        ]);

        StockMovement::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'stockable_id' => $productA->id,
            'stockable_type' => Product::class,
            'movement_type' => 'IN',
            'quantity' => 10,
            'sourceable_id' => $adj->id,
            'sourceable_type' => StockAdjustment::class,
            'notes' => 'Stok awal A',
        ]);

        // Superadmin Toko B tidak boleh mengintip riwayat stok produk Toko A -> 404
        $this->actingAs($this->superadminB, 'sanctum')
            ->getJson("/api/v1/reports/stock-history?item_type=product&item_id={$productA->id}")
            ->assertStatus(404);

        // Superadmin Toko A tetap bisa melihatnya -> 200
        $this->actingAs($this->superadminA, 'sanctum')
            ->getJson("/api/v1/reports/stock-history?item_type=product&item_id={$productA->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data');
    }

    #[Test]
    public function developer_cannot_corrupt_store_ledgers_and_account_3102_is_store_scoped(): void
    {
        $cashA = Account::withoutGlobalScopes()->where('store_id', $this->storeA->id)->where('code', '1101')->firstOrFail();
        $cashB = Account::withoutGlobalScopes()->where('store_id', $this->storeB->id)->where('code', '1101')->firstOrFail();
        $revA = Account::withoutGlobalScopes()->where('store_id', $this->storeA->id)->where('code', '4101')->firstOrFail();
        $revB = Account::withoutGlobalScopes()->where('store_id', $this->storeB->id)->where('code', '4101')->firstOrFail();
        $reA = Account::withoutGlobalScopes()->where('store_id', $this->storeA->id)->where('code', '3102')->firstOrFail();

        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'account_id' => $revA->id,
            'journalable_type' => Account::class,
            'journalable_id' => $revA->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 100000,
            'description' => 'Pendapatan A',
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $this->storeB->id,
            'account_id' => $revB->id,
            'journalable_type' => Account::class,
            'journalable_id' => $revB->id,
            'date' => now()->toDateString(),
            'debit' => 0,
            'credit' => 500000,
            'description' => 'Pendapatan B',
        ]);

        // 1. Developer panggil GET /accounts/{3102_A}/transactions tidak boleh mencampur pendapatan Toko B
        $this->actingAs($this->developer, 'sanctum')
            ->getJson("/api/v1/accounts/{$reA->id}/transactions")
            ->assertOk()
            ->assertJsonPath('summary.total_revenue', 100000);

        // 2. Developer tidak boleh panggil POST /tax-payments, POST /chatbot, atau POST /expenses
        $this->actingAs($this->developer, 'sanctum')
            ->postJson('/api/v1/tax-payments', ['amount' => 1000, 'account_id' => $cashA->id])
            ->assertStatus(403);

        $this->actingAs($this->developer, 'sanctum')
            ->postJson('/api/v1/chatbot', ['message' => 'Ringkasan semua toko'])
            ->assertStatus(403);

        $this->actingAs($this->developer, 'sanctum')
            ->postJson('/api/v1/expenses', [
                'expense_category_id' => 1,
                'account_id' => $cashA->id,
                'amount' => 1000,
                'description' => 'Test dev expense',
            ])
            ->assertStatus(403);

        // 3. Developer tidak boleh membayar PO Toko A memakai kas Toko B -> 422
        $supplierA = Supplier::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Supplier A',
        ]);
        $planA = ProductPlanning::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'supplier_id' => $supplierA->id,
            'user_id' => $this->superadminA->id,
            'planning_number' => 'PO-W1-001',
            'status' => 'completed',
            'payment_status' => 'unpaid',
            'total_amount' => 50000,
        ]);

        $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/payments/purchase/{$planA->id}", [
                'account_id' => $cashB->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['account_id']);
    }

    #[Test]
    public function update_user_request_blocks_cross_tenant_oracle_and_peer_superadmin_takeover(): void
    {
        // 1. Superadmin A mencoba edit Superadmin B dengan password 6 char -> HARUS 403, bukan 422 oracle!
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/users/{$this->superadminB->id}", [
                'name' => 'Probe',
                'password' => '123456',
            ])
            ->assertStatus(403);

        // 2. Superadmin A mencoba edit/hapus Superadmin A2 (peer di toko sama) -> 403
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/users/{$this->superadminA2->id}", [
                'name' => 'Hijacked Peer',
                'email' => 'hijack@example.com',
            ])
            ->assertStatus(403);

        $this->actingAs($this->superadminA, 'sanctum')
            ->deleteJson("/api/v1/users/{$this->superadminA2->id}")
            ->assertStatus(403);

        // 3. Developer updateStore ubah password owner -> token owner langsung dicabut
        $this->superadminA->createToken('owner-session');
        $this->assertEquals(1, $this->superadminA->tokens()->count());

        $this->actingAs($this->developer, 'sanctum')
            ->putJson("/api/v1/developer/stores/{$this->storeA->id}", [
                'password' => 'DevChangedPass99!',
            ])
            ->assertOk();

        $this->assertEquals(0, $this->superadminA->tokens()->count());
    }

    #[Test]
    public function contact_otp_has_cooldown_and_store_registration_hashes_password_and_sets_verified_and_expiry(): void
    {
        // 1. Contact OTP cooldown: permintaan ke-1 -> 200, permintaan ke-2 segera -> 429
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/users/request-contact-otp')
            ->assertOk();

        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/users/request-contact-otp')
            ->assertStatus(429);

        // 2. Registrasi toko: password di cache sudah ter-hash (tidak plaintext!), email_verified_at terisi, expires_at dikirim
        $plainPass = 'SuperSecretPass99!';
        $reqRes = $this->postJson('/api/v1/register-store/request-otp', [
            'store_name' => 'Toko Hash Aman',
            'owner_name' => 'Pemilik Aman',
            'email' => 'aman.w1@example.com',
            'password' => $plainPass,
            'phone' => '081299887766',
            'verification_method' => 'email',
        ])->assertOk();

        $regKey = (string) $reqRes->json('registration_key');
        $cachedPending = Cache::get("reg_pending_{$regKey}");
        $this->assertIsArray($cachedPending);
        $this->assertNotSame($plainPass, $cachedPending['password']);
        $this->assertTrue(Hash::check($plainPass, $cachedPending['password']));

        $otp = (string) Cache::get("reg_otp_{$regKey}");
        // SQLite legacy migration preserves global unique on expense_categories.name when a second store initializes in-memory
        if (\Illuminate\Support\Facades\DB::getDriverName() === 'sqlite') {
            \Illuminate\Support\Facades\DB::table('expense_categories')->delete();
        }
        $verifyRes = $this->postJson('/api/v1/register-store/verify-otp', [
            'registration_key' => $regKey,
            'otp' => $otp,
        ])->assertStatus(201);

        $verifyRes->assertJsonStructure(['access_token', 'expires_at', 'user', 'store']);

        $newOwner = User::where('email', 'aman.w1@example.com')->firstOrFail();
        $this->assertNotNull($newOwner->email_verified_at);
        $this->assertTrue(Hash::check($plainPass, $newOwner->password));

        // 3. Kasir bisa akses GET /accounts (hanya menerima akun kas/bank likuid untuk ExpenseModal)
        $accRes = $this->actingAs($this->cashierA, 'sanctum')
            ->getJson('/api/v1/accounts')
            ->assertOk();

        $returnedAccounts = $accRes->json('data');
        $this->assertNotEmpty($returnedAccounts);
        foreach ($returnedAccounts as $acc) {
            $this->assertTrue((bool) $acc['is_cash_account'], "Kasir tidak boleh melihat akun non-kas {$acc['code']}");
        }

        // 4. Logout via actingAs (TransientToken) tidak melempar 500
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/logout')
            ->assertOk();
    }
}
