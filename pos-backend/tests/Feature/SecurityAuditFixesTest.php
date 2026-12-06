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
use App\Models\Setting;
use App\Models\Store;
use App\Models\User;
use App\Models\Voucher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class SecurityAuditFixesTest extends TestCase
{
    use RefreshDatabase;

    protected Store $storeA;
    protected Store $storeB;
    protected User $superadminA;
    protected User $cashierA;
    protected User $superadminB;
    protected User $cashierB;
    protected User $developer;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->storeA = Store::first() ?? Store::create([
            'name' => 'Toko Alpha',
            'slug' => 'toko-alpha',
            'code' => 'ALPHA01',
            'status' => 'active',
            'tax_rate_percent' => 11.00,
            'payout_bank_name' => 'BCA',
            'payout_account_number' => '111222333',
            'payout_account_holder' => 'Owner Alpha',
        ]);
        $this->storeA->update([
            'name' => 'Toko Alpha',
            'code' => 'ALPHA01',
            'payout_bank_name' => 'BCA',
            'payout_account_number' => '111222333',
            'payout_account_holder' => 'Owner Alpha',
        ]);

        $this->storeB = Store::create([
            'name' => 'Toko Beta',
            'slug' => 'toko-beta',
            'code' => 'BETA02',
            'status' => 'active',
            'tax_rate_percent' => 0.00,
            'payout_bank_name' => 'Mandiri',
            'payout_account_number' => '999888777',
            'payout_account_holder' => 'Owner Beta',
        ]);

        $this->superadminA = User::factory()->create(['store_id' => $this->storeA->id, 'email' => 'sa.alpha@example.com']);
        $this->superadminA->assignRole('Superadmin');

        $this->cashierA = User::factory()->create(['store_id' => $this->storeA->id, 'email' => 'kasir.alpha@example.com']);
        $this->cashierA->assignRole('Kasir');

        $this->superadminB = User::factory()->create(['store_id' => $this->storeB->id, 'email' => 'sa.beta@example.com']);
        $this->superadminB->assignRole('Superadmin');

        $this->cashierB = User::factory()->create(['store_id' => $this->storeB->id, 'email' => 'kasir.beta@example.com']);
        $this->cashierB->assignRole('Kasir');

        $this->developer = User::factory()->create(['store_id' => null, 'email' => 'dev.platform@example.com']);
        $this->developer->assignRole('Developer');
    }

    protected function seedStoreAccounts(Store $store): void
    {
        $defs = [
            ['code' => '1101', 'name' => 'Kas Tunai', 'type' => 'Aset', 'is_system' => true],
            ['code' => '1102', 'name' => 'Kas Bank / Digital', 'type' => 'Aset', 'is_system' => true],
            ['code' => '1103', 'name' => 'Persediaan Barang', 'type' => 'Aset', 'is_system' => true],
            ['code' => '2102', 'name' => 'Titipan Pajak PPN', 'type' => 'Liabilitas', 'is_system' => true],
            ['code' => '3101', 'name' => 'Modal Pemilik', 'type' => 'Ekuitas', 'is_system' => true],
            ['code' => '3102', 'name' => 'Laba Ditahan', 'type' => 'Ekuitas', 'is_system' => true],
            ['code' => '4101', 'name' => 'Pendapatan Penjualan', 'type' => 'Pendapatan', 'is_system' => true],
            ['code' => '5101', 'name' => 'HPP', 'type' => 'Biaya', 'is_system' => true],
            ['code' => '5102', 'name' => 'Biaya Operasional', 'type' => 'Biaya', 'is_system' => true],
            ['code' => '5103', 'name' => 'Diskon Penjualan', 'type' => 'Biaya', 'is_system' => true],
        ];
        foreach ($defs as $d) {
            Account::withoutGlobalScopes()->firstOrCreate(
                ['store_id' => $store->id, 'code' => $d['code']],
                array_merge($d, ['store_id' => $store->id])
            );
        }
    }

    #[Test]
    public function settings_endpoint_never_leaks_secrets_and_isolates_store_settings(): void
    {
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'app_name'], ['value' => 'POSSAS Enterprise']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'midtrans_server_key'], ['value' => 'SB-Mid-server-SUPERSECRET']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'midtrans_client_key'], ['value' => 'SB-Mid-client-SECRET']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => $this->storeA->id, 'key' => 'receipt_footer'], ['value' => 'Footer Rahasia Alpha']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => $this->storeA->id, 'key' => 'iris_secret_key'], ['value' => 'STORE-A-SECRET']);

        // 1. Guest tidak boleh menerima secret maupun setting Toko A
        $guestRes = $this->getJson('/api/v1/settings');
        $guestRes->assertStatus(200);
        $guestData = $guestRes->json();
        $this->assertSame('POSSAS Enterprise', $guestData['app_name'] ?? null);
        $this->assertArrayNotHasKey('midtrans_server_key', $guestData);
        $this->assertArrayNotHasKey('midtrans_client_key', $guestData);
        $this->assertArrayNotHasKey('payout_account_number', $guestData);
        $this->assertArrayNotHasKey('receipt_footer', $guestData);

        // 2. Superadmin Toko B tidak boleh menerima secret maupun setting Toko A
        $storeBRes = $this->actingAs($this->superadminB, 'sanctum')->getJson('/api/v1/settings');
        $storeBRes->assertStatus(200);
        $storeBData = $storeBRes->json();
        $this->assertSame('Toko Beta', $storeBData['store_name']);
        $this->assertSame('BETA02', $storeBData['store_code']);
        $this->assertSame('999888777', $storeBData['payout_account_number']);
        $this->assertArrayNotHasKey('midtrans_server_key', $storeBData);
        $this->assertArrayNotHasKey('midtrans_client_key', $storeBData);
        $this->assertNotSame('Footer Rahasia Alpha', $storeBData['receipt_footer'] ?? null);

        // 3. Developer tetap dapat mengakses master midtrans_server_key melalui /developer/settings
        $devRes = $this->actingAs($this->developer, 'sanctum')->getJson('/api/v1/developer/settings');
        $devRes->assertStatus(200)
            ->assertJsonPath('midtrans_server_key', 'SB-Mid-server-SUPERSECRET');
    }

    #[Test]
    public function superadmin_cannot_access_modify_or_delete_other_store_users_or_developer(): void
    {
        // Akses ke Kasir Toko B -> 403
        $this->actingAs($this->superadminA, 'sanctum')
            ->getJson("/api/v1/users/{$this->cashierB->id}")
            ->assertStatus(403);

        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/users/{$this->cashierB->id}", [
                'name' => 'Hacked Name',
                'email' => $this->cashierB->email,
                'roles' => ['Kasir'],
            ])
            ->assertStatus(403);

        $this->actingAs($this->superadminA, 'sanctum')
            ->deleteJson("/api/v1/users/{$this->cashierB->id}")
            ->assertStatus(403);

        // Akses ke Platform Developer -> 403
        $this->actingAs($this->superadminA, 'sanctum')
            ->getJson("/api/v1/users/{$this->developer->id}")
            ->assertStatus(403);

        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/users/{$this->developer->id}", [
                'name' => 'Hacked Dev',
                'email' => $this->developer->email,
                'roles' => ['Kasir'],
            ])
            ->assertStatus(403);

        $this->actingAs($this->superadminA, 'sanctum')
            ->deleteJson("/api/v1/users/{$this->developer->id}")
            ->assertStatus(403);

        // Akses ke Kasir Toko A sendiri -> 200 OK
        $this->actingAs($this->superadminA, 'sanctum')
            ->getJson("/api/v1/users/{$this->cashierA->id}")
            ->assertStatus(200);
    }

    #[Test]
    public function audit_trail_is_scoped_to_current_store_for_superadmin(): void
    {
        activity()->causedBy($this->superadminA)->log('Aktivitas Toko Alpha');
        activity()->causedBy($this->superadminB)->log('Aktivitas Rahasia Toko Beta');
        activity()->causedBy($this->developer)->log('Aktivitas Rahasia Developer');

        $res = $this->actingAs($this->superadminA, 'sanctum')->getJson('/api/v1/audit-trail');
        $res->assertStatus(200);

        $descriptions = collect($res->json())->pluck('description')->all();
        $this->assertContains('Aktivitas Toko Alpha', $descriptions);
        $this->assertNotContains('Aktivitas Rahasia Toko Beta', $descriptions);
        $this->assertNotContains('Aktivitas Rahasia Developer', $descriptions);
    }

    #[Test]
    public function expired_and_cancelled_qris_sales_do_not_consume_voucher_quota(): void
    {
        $this->seedStoreAccounts($this->storeA);

        $category = Category::withoutGlobalScopes()->create(['store_id' => $this->storeA->id, 'name' => 'Minuman']);
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'category_id' => $category->id,
            'name' => 'Kopi Susu',
            'price' => 25000,
            'cost' => 10000,
            'stock' => 20,
        ]);
        $pm = PaymentMethod::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Tunai',
            'type' => 'cash',
            'is_active' => true,
        ]);
        $session = CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'opening_balance' => 100000,
            'status' => 'open',
            'opened_at' => now(),
        ]);

        Voucher::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'code' => 'PROMO1',
            'type' => 'fixed',
            'value' => 5000,
            'max_uses' => 1,
            'is_active' => true,
        ]);

        // 2 transaksi gagal/batal dengan voucher PROMO1 tidak boleh menghabiskan kuota
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $pm->id,
            'total_amount' => 25000,
            'voucher_code' => 'PROMO1',
            'discount_amount' => 5000,
            'tax_amount' => 0,
            'final_amount' => 20000,
            'payment_status' => 'expired',
        ]);
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $pm->id,
            'total_amount' => 25000,
            'voucher_code' => 'PROMO1',
            'discount_amount' => 5000,
            'tax_amount' => 0,
            'final_amount' => 20000,
            'payment_status' => 'cancelled',
        ]);

        // Transaksi pertama yang berhasil -> harus 201
        $first = $this->actingAs($this->cashierA, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $pm->id,
            'voucher_code' => 'PROMO1',
            'details' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);
        $first->assertStatus(201);

        // Transaksi kedua -> kuota max_uses=1 sekarang benar-benar habis -> 422
        $second = $this->actingAs($this->cashierA, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $pm->id,
            'voucher_code' => 'PROMO1',
            'details' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);
        $second->assertStatus(422);
    }

    #[Test]
    public function sale_stores_historical_cost_and_return_uses_historical_cogs(): void
    {
        $this->seedStoreAccounts($this->storeA);

        $category = Category::withoutGlobalScopes()->create(['store_id' => $this->storeA->id, 'name' => 'Makanan']);
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'category_id' => $category->id,
            'name' => 'Roti Bakar',
            'price' => 20000,
            'cost' => 8000,
            'stock' => 10,
        ]);
        $pm = PaymentMethod::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Tunai',
            'type' => 'cash',
            'is_active' => true,
        ]);
        CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'opening_balance' => 100000,
            'status' => 'open',
            'opened_at' => now(),
        ]);

        // 1. Jual 2 unit saat HPP = 8.000
        $saleRes = $this->actingAs($this->cashierA, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $pm->id,
            'details' => [
                ['product_id' => $product->id, 'quantity' => 2],
            ],
        ]);
        $saleRes->assertStatus(201);
        $saleId = $saleRes->json('data.id');

        $saleDetail = SaleDetail::withoutGlobalScopes()->where('sale_id', $saleId)->firstOrFail();
        $this->assertEquals(8000.0, (float) $saleDetail->cost_per_unit);

        // 2. Harga modal produk naik menjadi 15.000 setelah transaksi
        $product->update(['cost' => 15000]);

        // 3. Retur 1 unit -> jurnal reversal HPP wajib menggunakan 8.000 (historis), bukan 15.000
        $retRes = $this->actingAs($this->cashierA, 'sanctum')->postJson("/api/v1/sales/{$saleId}/returns", [
            'notes' => 'Test retur HPP historis',
            'details' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);
        $retRes->assertStatus(201);

        $cogsAccount = Account::withoutGlobalScopes()->where('store_id', $this->storeA->id)->where('code', '5101')->firstOrFail();
        $returnCogsEntry = JournalEntry::withoutGlobalScopes()
            ->where('store_id', $this->storeA->id)
            ->where('account_id', $cogsAccount->id)
            ->where('description', "Retur HPP #{$saleId}")
            ->firstOrFail();

        $this->assertEquals(8000.0, (float) $returnCogsEntry->credit);
    }

    #[Test]
    public function verify_reset_otp_and_reset_password_reject_expired_db_tokens(): void
    {
        $otp = '654321';
        Cache::forget("reset_otp_{$this->superadminA->email}");

        DB::table('password_reset_tokens')->updateOrInsert(
            ['email' => $this->superadminA->email],
            [
                'token' => Hash::make($otp),
                'created_at' => now()->subMinutes(16),
            ]
        );

        $this->postJson('/api/v1/auth/verify-reset-otp', [
            'email' => $this->superadminA->email,
            'otp' => $otp,
        ])->assertStatus(422);

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => $this->superadminA->email,
            'otp' => $otp,
            'password' => 'newpass123',
            'password_confirmation' => 'newpass123',
        ])->assertStatus(422);

        // Alur normal via sendResetOtp menerbitkan reset_token tanpa membocorkan raw email
        $sendRes = $this->postJson('/api/v1/auth/forgot-password', [
            'identifier' => $this->superadminA->email,
        ]);
        $sendRes->assertStatus(200);
        $this->assertArrayNotHasKey('email', $sendRes->json());
        $this->assertNotEmpty($sendRes->json('reset_token'));

        $freshOtp = Cache::get("reset_otp_{$this->superadminA->email}");
        $this->postJson('/api/v1/auth/verify-reset-otp', [
            'reset_token' => $sendRes->json('reset_token'),
            'otp' => $freshOtp,
        ])->assertStatus(200)->assertJsonPath('valid', true);
    }

    #[Test]
    public function payout_controller_reads_global_platform_settings_without_store_scope(): void
    {
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_fee_percent'], ['value' => '1.5']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'midtrans_mdr_percent'], ['value' => '0.8']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_min_payout'], ['value' => '75000']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_payout_fee'], ['value' => '3500']);

        $res = $this->actingAs($this->superadminB, 'sanctum')->getJson('/api/v1/payouts/summary');
        $res->assertStatus(200)
            ->assertJsonPath('financials.platform_fee_percent', 1.5)
            ->assertJsonPath('financials.mdr_fee_percent', 0.8)
            ->assertJsonPath('financials.min_payout_threshold', 75000)
            ->assertJsonPath('financials.payout_admin_fee', 3500);
    }

    #[Test]
    public function process_developer_payout_rejects_already_processed_payout_and_prevents_double_journal(): void
    {
        $this->seedStoreAccounts($this->storeA);

        $payoutCompleted = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->superadminA->id,
            'amount' => 100000,
            'fee_amount' => 2500,
            'net_amount' => 97500,
            'bank_name' => 'BCA',
            'account_number' => '111222333',
            'account_holder' => 'Owner Alpha',
            'status' => 'pending',
        ]);

        // Proses pertama kali -> 200 OK & jurnal tercatat 1 kali
        $first = $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutCompleted->id}/process", [
                'status' => 'completed',
                'reference_note' => 'TRF-001',
            ]);
        $first->assertStatus(200);

        $journalCountAfterFirst = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', PayoutRequest::class)
            ->where('journalable_id', $payoutCompleted->id)
            ->count();
        $this->assertGreaterThan(0, $journalCountAfterFirst);

        // Proses ulang payout yang sudah completed -> wajib ditolak 422 & jurnal tidak bertambah
        $second = $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutCompleted->id}/process", [
                'status' => 'completed',
                'reference_note' => 'TRF-DUPLICATE',
            ]);
        $second->assertStatus(422);

        $journalCountAfterSecond = JournalEntry::withoutGlobalScopes()
            ->where('journalable_type', PayoutRequest::class)
            ->where('journalable_id', $payoutCompleted->id)
            ->count();
        $this->assertSame($journalCountAfterFirst, $journalCountAfterSecond);

        // Proses ulang payout yang sudah rejected -> wajib ditolak 422
        $payoutRejected = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->superadminA->id,
            'amount' => 50000,
            'fee_amount' => 2500,
            'net_amount' => 47500,
            'bank_name' => 'BCA',
            'account_number' => '111222333',
            'account_holder' => 'Owner Alpha',
            'status' => 'rejected',
        ]);

        $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutRejected->id}/process", [
                'status' => 'completed',
            ])
            ->assertStatus(422);
    }

    #[Test]
    public function disburse_iris_payout_rejects_non_pending_payout(): void
    {
        foreach (['processing', 'completed', 'rejected'] as $status) {
            $payout = PayoutRequest::withoutGlobalScopes()->create([
                'store_id' => $this->storeA->id,
                'user_id' => $this->superadminA->id,
                'amount' => 75000,
                'fee_amount' => 2500,
                'net_amount' => 72500,
                'bank_name' => 'BCA',
                'account_number' => '111222333',
                'account_holder' => 'Owner Alpha',
                'status' => $status,
            ]);

            $this->actingAs($this->developer, 'sanctum')
                ->postJson("/api/v1/developer/payouts/{$payout->id}/disburse-iris")
                ->assertStatus(422);
        }
    }

    #[Test]
    public function cashier_is_forbidden_from_accessing_chatbot_endpoint(): void
    {
        $this->actingAs($this->cashierA, 'sanctum')
            ->postJson('/api/v1/chatbot', ['message' => 'Berapa omzet dan saldo kas toko?'])
            ->assertStatus(403);
    }

    #[Test]
    public function dashboard_and_sales_report_exclude_unpaid_qris_transactions(): void
    {
        $this->seedStoreAccounts($this->storeA);

        $category = Category::withoutGlobalScopes()->create(['store_id' => $this->storeA->id, 'name' => 'Menu']);
        $paidProduct = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'category_id' => $category->id,
            'name' => 'Espresso Lunas',
            'price' => 30000,
            'cost' => 10000,
            'stock' => 50,
        ]);
        $unpaidProduct = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'category_id' => $category->id,
            'name' => 'Matcha Batal QRIS',
            'price' => 90000,
            'cost' => 20000,
            'stock' => 50,
        ]);
        $pmQris = PaymentMethod::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'QRIS',
            'type' => 'non-cash',
            'is_active' => true,
        ]);
        $session = CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'opening_balance' => 100000,
            'status' => 'open',
            'opened_at' => now()->subHour(),
        ]);

        // 1 transaksi PAID yang sah
        $paidSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $pmQris->id,
            'total_amount' => 30000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 30000,
            'payment_status' => 'paid',
        ]);
        SaleDetail::withoutGlobalScopes()->create([
            'sale_id' => $paidSale->id,
            'product_id' => $paidProduct->id,
            'quantity' => 1,
            'price_per_unit' => 30000,
            'cost_per_unit' => 10000,
            'subtotal' => 30000,
        ]);

        // 3 transaksi QRIS pending / expired / cancelled (tidak boleh masuk omzet, count, maupun top_products)
        foreach (['pending', 'expired', 'cancelled'] as $badStatus) {
            $badSale = Sale::withoutGlobalScopes()->create([
                'store_id' => $this->storeA->id,
                'user_id' => $this->cashierA->id,
                'cashier_session_id' => $session->id,
                'payment_method_id' => $pmQris->id,
                'total_amount' => 90000,
                'discount_amount' => 0,
                'tax_amount' => 0,
                'final_amount' => 90000,
                'payment_status' => $badStatus,
            ]);
            SaleDetail::withoutGlobalScopes()->create([
                'sale_id' => $badSale->id,
                'product_id' => $unpaidProduct->id,
                'quantity' => 5,
                'price_per_unit' => 90000,
                'cost_per_unit' => 20000,
                'subtotal' => 450000,
            ]);
        }

        $dashRes = $this->actingAs($this->superadminA, 'sanctum')->getJson('/api/v1/dashboard');
        $dashRes->assertStatus(200)
            ->assertJsonPath('transaction_today', 1)
            ->assertJsonPath('active_cashiers.0.total_sales', 30000)
            ->assertJsonPath('active_cashiers.0.total_transactions', 1);

        $topNames = collect($dashRes->json('top_products_today'))->pluck('name')->all();
        $this->assertContains('Espresso Lunas', $topNames);
        $this->assertNotContains('Matcha Batal QRIS', $topNames);

        // Sales report summary juga hanya menghitung transaksi paid/completed
        $reportRes = $this->actingAs($this->superadminA, 'sanctum')->getJson('/api/v1/reports/sales');
        $reportRes->assertStatus(200)
            ->assertJsonPath('summary.total_revenue', 30000)
            ->assertJsonPath('summary.paid_transactions', 1);
    }

    #[Test]
    public function superadmin_setting_update_ignores_platform_system_keys(): void
    {
        Setting::withoutGlobalScopes()->updateOrCreate(
            ['store_id' => null, 'key' => 'platform_fee_percent'],
            ['value' => '0.5']
        );

        $res = $this->actingAs($this->superadminA, 'sanctum')->postJson('/api/v1/settings', [
            'settings' => [
                'store_name' => 'Toko Alpha Updated',
                'receipt_footer' => 'Terima kasih Alpha!',
                'platform_fee_percent' => '0',
                'midtrans_mdr_percent' => '0',
                'app_name' => 'Hacked Brand',
            ],
        ]);
        $res->assertStatus(200);

        // Key toko yang sah tersimpan
        $this->assertDatabaseHas('settings', [
            'store_id' => $this->storeA->id,
            'key' => 'store_name',
            'value' => 'Toko Alpha Updated',
        ]);
        $this->assertDatabaseHas('settings', [
            'store_id' => $this->storeA->id,
            'key' => 'receipt_footer',
            'value' => 'Terima kasih Alpha!',
        ]);

        // Key sistem platform TIDAK tersimpan di baris milik toko maupun mengubah global setting
        $this->assertDatabaseMissing('settings', [
            'store_id' => $this->storeA->id,
            'key' => 'platform_fee_percent',
        ]);
        $this->assertDatabaseMissing('settings', [
            'store_id' => $this->storeA->id,
            'key' => 'midtrans_mdr_percent',
        ]);
        $this->assertDatabaseMissing('settings', [
            'store_id' => $this->storeA->id,
            'key' => 'app_name',
        ]);
        $this->assertDatabaseHas('settings', [
            'store_id' => null,
            'key' => 'platform_fee_percent',
            'value' => '0.5',
        ]);
    }

    #[Test]
    public function sale_return_with_empty_payload_returns_422_instead_of_500(): void
    {
        $this->seedStoreAccounts($this->storeA);

        $pm = PaymentMethod::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Tunai',
            'type' => 'cash',
            'is_active' => true,
        ]);
        $session = CashierSession::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'opening_balance' => 100000,
            'status' => 'open',
            'opened_at' => now(),
        ]);
        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'user_id' => $this->cashierA->id,
            'cashier_session_id' => $session->id,
            'payment_method_id' => $pm->id,
            'total_amount' => 25000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 25000,
            'payment_status' => 'paid',
        ]);

        // Payload kosong {} wajib mengembalikan 422 (ValidationException), bukan 500
        $this->actingAs($this->cashierA, 'sanctum')
            ->postJson("/api/v1/sales/{$sale->id}/returns", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['details']);
    }
}
