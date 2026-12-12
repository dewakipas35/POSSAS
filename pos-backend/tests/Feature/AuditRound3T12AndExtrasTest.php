<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Material;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T12AndExtrasTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $superadmin;
    protected User $cashier;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T12',
            'slug' => 'toko-t12',
            'code' => 'TOK12',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_t12',
            'email' => 'owner.t12@example.com',
            'password' => Hash::make('OwnerStrong12!'),
        ]);
        $this->superadmin->assignRole('Superadmin');

        $this->cashier = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'kasir_t12',
            'email' => 'kasir.t12@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $this->cashier->assignRole('Kasir');
    }

    #[Test]
    public function t12a_liquid_account_uses_explicit_is_cash_account_flag_not_name_keywords(): void
    {
        // Akun bernama "Dompet Kas Rahasia" dengan is_cash_account=false TIDAK dianggap likuid
        $nonCashByFlag = Account::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => '1198',
            'name' => 'Dompet Kas Rahasia',
            'type' => 'Aset',
            'is_cash_account' => false,
            'is_system' => false,
        ]);
        $this->assertFalse($nonCashByFlag->isLiquidCashOrBank());

        // Akun bernama "Brankas Utama" (tanpa keyword kas/bank) dengan is_cash_account=true HARUS dianggap likuid
        $cashByFlag = Account::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'code' => '1199',
            'name' => 'Brankas Utama',
            'type' => 'Aset',
            'is_cash_account' => true,
            'is_system' => false,
        ]);
        $this->assertTrue($cashByFlag->isLiquidCashOrBank());
        $this->assertTrue(Account::withoutGlobalScopes()->liquidCashOrBank()->where('id', $cashByFlag->id)->exists());
        $this->assertFalse(Account::withoutGlobalScopes()->liquidCashOrBank()->where('id', $nonCashByFlag->id)->exists());

        // 1103 tidak boleh pernah true walau dipaksa
        $acc1103 = Account::withoutGlobalScopes()->where('store_id', $this->store->id)->where('code', '1103')->firstOrFail();
        $acc1103->is_cash_account = true;
        $this->assertFalse($acc1103->isLiquidCashOrBank());

        // Superadmin tidak boleh membuat akun Biaya dengan is_cash_account=true
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/accounts', [
                'name' => 'Biaya Listrik',
                'type' => 'Biaya',
                'is_cash_account' => true,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('is_cash_account');

        // Superadmin boleh membuat akun Aset dengan is_cash_account=true
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/accounts', [
                'name' => 'Brankas Cadangan',
                'type' => 'Aset',
                'is_cash_account' => true,
            ])
            ->assertCreated()
            ->assertJsonPath('data.is_cash_account', true);
    }

    #[Test]
    public function t12b_initial_stock_is_allowed_only_once_when_stock_is_zero_and_no_movements_exist(): void
    {
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Produk Awal T12',
            'price' => 25000,
            'cost' => 10000,
            'stock' => 0,
        ]);

        // Pertama kali (stok 0, belum ada StockMovement) -> SUKSES
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson("/api/v1/products/{$product->id}/adjust-stock", [
                'new_stock' => 10,
                'notes' => 'Input stok awal toko',
                'is_initial_stock' => true,
            ])
            ->assertOk();

        // Kedua kali (stok sudah > 0 & sudah ada movement) -> DITOLAK 422
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson("/api/v1/products/{$product->id}/adjust-stock", [
                'new_stock' => 20,
                'notes' => 'Coba input stok awal kedua',
                'is_initial_stock' => true,
            ])
            ->assertStatus(422);

        // Bahan baku juga mengikuti aturan yang sama
        $material = Material::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'Gula T12',
            'unit' => 'kg',
            'cost' => 15000,
            'stock' => 5,
        ]);

        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson("/api/v1/materials/{$material->id}/adjust-stock", [
                'new_stock' => 10,
                'notes' => 'Coba stok awal saat stok sudah > 0',
                'is_initial_stock' => true,
            ])
            ->assertStatus(422);
    }

    #[Test]
    public function t12c_non_system_payment_method_type_is_locked_after_used_in_sale(): void
    {
        $edc = PaymentMethod::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'name' => 'EDC BCA',
            'type' => 'non-cash',
            'is_active' => true,
            'is_gateway' => false,
            'is_system' => false,
        ]);

        // Belum dipakai di Sale -> boleh ubah type
        $this->actingAs($this->superadmin, 'sanctum')
            ->putJson("/api/v1/payment-methods/{$edc->id}", [
                'name' => 'EDC BCA',
                'type' => 'cash',
                'is_active' => true,
            ])
            ->assertOk();

        // Buat 1 Sale memakai metode ini
        Sale::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->cashier->id,
            'payment_method_id' => $edc->id,
            'total_amount' => 10000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 10000,
            'payment_status' => 'paid',
        ]);

        // Sudah dipakai di Sale -> perubahan type ditolak 422
        $this->actingAs($this->superadmin, 'sanctum')
            ->putJson("/api/v1/payment-methods/{$edc->id}", [
                'name' => 'EDC BCA',
                'type' => 'non-cash',
                'is_active' => true,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('type');
    }

    #[Test]
    public function extras_chatbot_removes_hardcoded_numbers_uses_header_key_and_rejects_unknown_payout_bank(): void
    {
        // 1. Chatbot offline (tanpa API key) tidak mengembalikan angka hardcode Rp 130.000
        config(['services.gemini.api_key' => '']);
        $offlineResp = $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/chatbot', ['message' => 'Kenapa uang diharapkan 130 ribu?'])
            ->assertOk();

        $reply = (string) $offlineResp->json('reply');
        $this->assertStringNotContainsString('130.000', $reply);
        $this->assertStringNotContainsString('eksimer', strtolower($reply));

        // 2. Chatbot dengan API key mengirim header x-goog-api-key, BUKAN ?key= di query string
        config(['services.gemini.api_key' => 'TEST-GEMINI-SECRET-KEY']);
        $capturedUrl = null;
        $capturedHeader = null;

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => function ($request) use (&$capturedUrl, &$capturedHeader) {
                $capturedUrl = $request->url();
                $capturedHeader = $request->header('x-goog-api-key')[0] ?? null;
                return Http::response([
                    'candidates' => [
                        ['content' => ['parts' => [['text' => 'Ringkasan laporan siap.']]]],
                    ],
                ], 200);
            },
        ]);

        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/chatbot', ['message' => 'Halo'])
            ->assertOk();

        $this->assertNotNull($capturedUrl);
        $this->assertStringNotContainsString('key=', $capturedUrl);
        $this->assertSame('TEST-GEMINI-SECRET-KEY', $capturedHeader);

        // 3. Rekening payout dengan nama bank tidak dikenal ditolak 422 saat menyimpan setting
        $this->actingAs($this->superadmin, 'sanctum')
            ->postJson('/api/v1/settings', [
                'settings' => [
                    'payout_bank_name' => 'Bank Fiktif XYZ',
                    'payout_account_number' => '1234567890',
                    'payout_account_holder' => 'Owner T12',
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('settings.payout_bank_name');
    }
}
