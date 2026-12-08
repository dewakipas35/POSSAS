<?php

namespace Tests\Feature;

use App\Http\Requests\StoreAccountRequest;
use App\Http\Requests\StorePurchaseOrderRequest;
use App\Http\Requests\UpdateAccountRequest;
use App\Http\Requests\UpdateSettingRequest;
use App\Models\Account;
use App\Models\Material;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\ProductPlanning;
use App\Models\ProductPlanningDetail;
use App\Models\Store;
use App\Models\Supplier;
use App\Models\User;
use App\Models\Voucher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class ValidationAuditFixesTest extends TestCase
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
        ]);
        $this->storeA->update([
            'name' => 'Toko Alpha',
            'code' => 'ALPHA01',
        ]);

        $this->storeB = Store::create([
            'name' => 'Toko Beta',
            'slug' => 'toko-beta',
            'code' => 'BETA02',
            'status' => 'active',
        ]);

        $this->superadminA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'owner_alpha',
            'email' => 'sa.alpha@example.com',
        ]);
        $this->superadminA->assignRole('Superadmin');

        $this->cashierA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'username' => 'kasir_alpha',
            'email' => 'kasir.alpha@example.com',
        ]);
        $this->cashierA->assignRole('Kasir');

        $this->superadminB = User::factory()->create([
            'store_id' => $this->storeB->id,
            'username' => 'owner_beta',
            'email' => 'sa.beta@example.com',
        ]);
        $this->superadminB->assignRole('Superadmin');

        $this->cashierB = User::factory()->create([
            'store_id' => $this->storeB->id,
            'username' => 'kasir_beta',
            'email' => 'kasir.beta@example.com',
        ]);
        $this->cashierB->assignRole('Kasir');

        $this->developer = User::factory()->create([
            'store_id' => null,
            'username' => 'dev_master',
            'email' => 'dev.platform@example.com',
        ]);
        $this->developer->assignRole('Developer');
    }

    #[Test]
    public function multi_tenant_unique_allows_same_names_and_codes_across_stores_but_blocks_within_same_store(): void
    {
        // --- 1. Materials ---
        $matA = $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/materials', [
                'name' => 'Gula Pasir',
                'unit' => 'kg',
                'cost' => 15000,
            ])
            ->assertStatus(201)
            ->json();

        // Duplikat di dalam Toko A ditolak 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/materials', [
                'name' => 'Gula Pasir',
                'unit' => 'kg',
                'cost' => 16000,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);

        // Toko B BERHASIL memakai nama yang sama ('Gula Pasir')
        $matB = $this->actingAs($this->superadminB, 'sanctum')
            ->postJson('/api/v1/materials', [
                'name' => 'Gula Pasir',
                'unit' => 'kg',
                'cost' => 14500,
            ])
            ->assertStatus(201)
            ->json();

        // Update Toko B mempertahankan namanya sendiri -> 200
        $this->actingAs($this->superadminB, 'sanctum')
            ->putJson("/api/v1/materials/{$matB['id']}", [
                'name' => 'Gula Pasir',
                'unit' => 'gram',
                'cost' => 15000,
            ])
            ->assertStatus(200);

        // --- 2. Payment Methods ---
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/payment-methods', [
                'name' => 'QRIS',
                'type' => 'non-cash',
                'is_active' => true,
            ])
            ->assertStatus(201);

        // Duplikat di dalam Toko A ditolak 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/payment-methods', [
                'name' => 'QRIS',
                'type' => 'non-cash',
                'is_active' => true,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);

        // Toko B BERHASIL memakai nama yang sama ('QRIS')
        $pmB = $this->actingAs($this->superadminB, 'sanctum')
            ->postJson('/api/v1/payment-methods', [
                'name' => 'QRIS',
                'type' => 'non-cash',
                'is_active' => true,
            ])
            ->assertStatus(201)
            ->json();

        // Update Toko B tetap mempertahankan 'QRIS' -> 200
        $this->actingAs($this->superadminB, 'sanctum')
            ->putJson("/api/v1/payment-methods/{$pmB['id']}", [
                'name' => 'QRIS',
                'type' => 'non-cash',
                'is_active' => false,
            ])
            ->assertStatus(200);

        // --- 3. Accounts ---
        Account::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'code' => '1101',
            'name' => 'Kas Tunai Alpha',
            'type' => 'Aset',
            'is_system' => true,
        ]);

        $accB1 = Account::withoutGlobalScopes()->create([
            'store_id' => $this->storeB->id,
            'code' => '1199',
            'name' => 'Kas Custom Beta',
            'type' => 'Aset',
            'is_system' => false,
        ]);

        Account::withoutGlobalScopes()->create([
            'store_id' => $this->storeB->id,
            'code' => '1105',
            'name' => 'Bank BCA Beta',
            'type' => 'Aset',
            'is_system' => false,
        ]);

        // Toko B BERHASIL mengedit akun miliknya ke kode '1101' meski Toko A sudah punya '1101'
        $this->actingAs($this->superadminB, 'sanctum')
            ->putJson("/api/v1/accounts/{$accB1->id}", [
                'name' => 'Kas Utama Beta',
                'code' => '1101',
                'type' => 'Aset',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.code', '1101');

        // Duplikat kode di dalam Toko B sendiri ('1105') tetap ditolak 422
        $this->actingAs($this->superadminB, 'sanctum')
            ->putJson("/api/v1/accounts/{$accB1->id}", [
                'name' => 'Kas Utama Beta',
                'code' => '1105',
                'type' => 'Aset',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['code']);

        // Tipe akun tidak valid ditolak 422 oleh UpdateAccountRequest
        $this->actingAs($this->superadminB, 'sanctum')
            ->putJson("/api/v1/accounts/{$accB1->id}", [
                'name' => 'Kas Utama Beta',
                'code' => '1101',
                'type' => 'InvalidType',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['type']);
    }

    #[Test]
    public function cross_tenant_exists_rules_reject_foreign_store_ids_with_422(): void
    {
        $accB = Account::withoutGlobalScopes()->create([
            'store_id' => $this->storeB->id,
            'code' => '1101',
            'name' => 'Kas Toko Beta',
            'type' => 'Aset',
            'is_system' => true,
        ]);

        $supplierA = Supplier::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Supplier Alpha',
        ]);
        $supplierB = Supplier::withoutGlobalScopes()->create([
            'store_id' => $this->storeB->id,
            'name' => 'Supplier Beta',
        ]);

        $productA = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Kopi Alpha',
            'price' => 20000,
            'cost' => 10000,
            'stock' => 10,
        ]);
        $productB = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeB->id,
            'name' => 'Kopi Beta',
            'price' => 20000,
            'cost' => 10000,
            'stock' => 10,
        ]);

        $planningA = ProductPlanning::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'supplier_id' => $supplierA->id,
            'user_id' => $this->superadminA->id,
            'planning_number' => 'PLAN-TEST-001',
            'status' => 'completed',
            'payment_status' => 'unpaid',
            'total_amount' => 100000,
        ]);

        // 1. TaxPaymentController::store menolak account_id milik Toko B -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/tax-payments', [
                'amount' => 10000,
                'account_id' => $accB->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['account_id']);

        // 2. PaymentController::payPurchase menolak account_id milik Toko B -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson("/api/v1/payments/purchase/{$planningA->id}", [
                'account_id' => $accB->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['account_id']);

        // 3. ReportController::generalLedger menolak account_id milik Toko B -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->getJson("/api/v1/reports/general-ledger?start_date=2026-01-01&end_date=2026-12-31&account_id={$accB->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['account_id']);

        // 4. ReportController::salesReport menolak user_id milik Toko B -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->getJson("/api/v1/reports/sales?user_id={$this->cashierB->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);

        // 5. StorePurchaseOrderRequest menolak supplier_id & product_id lintas toko serta duplikat product_id
        $this->actingAs($this->superadminA, 'sanctum');
        $poRequest = new StorePurchaseOrderRequest();
        $validatorCross = Validator::make([
            'supplier_id' => $supplierB->id,
            'details' => [
                ['product_id' => $productB->id, 'quantity' => 2, 'price_per_unit' => 10000],
            ],
        ], $poRequest->rules());
        $this->assertTrue($validatorCross->fails());
        $this->assertArrayHasKey('supplier_id', $validatorCross->errors()->toArray());
        $this->assertArrayHasKey('details.0.product_id', $validatorCross->errors()->toArray());

        $validatorDup = Validator::make([
            'supplier_id' => $supplierA->id,
            'details' => [
                ['product_id' => $productA->id, 'quantity' => 2, 'price_per_unit' => 10000],
                ['product_id' => $productA->id, 'quantity' => 3, 'price_per_unit' => 10000],
            ],
        ], $poRequest->rules());
        $this->assertTrue($validatorDup->fails());
        $this->assertArrayHasKey('details.0.product_id', $validatorDup->errors()->toArray());
        $this->assertArrayHasKey('details.1.product_id', $validatorDup->errors()->toArray());
    }

    #[Test]
    public function duplicate_email_and_username_return_422_instead_of_500(): void
    {
        // 1. StoreUserRequest: duplikat email -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/users', [
                'name' => 'Kasir Duplikat Email',
                'username' => 'kasir_unik_1',
                'email' => $this->superadminB->email,
                'password' => 'secret123',
                'roles' => ['Kasir'],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        // StoreUserRequest: duplikat username di toko yang sama -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/users', [
                'name' => 'Kasir Duplikat Username',
                'username' => 'kasir_alpha',
                'email' => 'kasir.baru.alpha@example.com',
                'password' => 'secret123',
                'roles' => ['Kasir'],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['username']);

        // StoreUserRequest: username yang sama di toko BERBEDA -> 201 OK
        $this->actingAs($this->superadminB, 'sanctum')
            ->postJson('/api/v1/users', [
                'name' => 'Kasir Beta Dengan Username Sama',
                'username' => 'kasir_alpha',
                'email' => 'kasir.beta.extra@example.com',
                'password' => 'secret123',
                'roles' => ['Kasir'],
            ])
            ->assertStatus(201);

        // 2. UpdateUserRequest: ubah email kasirA menjadi email user lain -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/users/{$this->cashierA->id}", [
                'name' => 'Kasir Alpha Updated',
                'username' => 'kasir_alpha',
                'email' => $this->superadminB->email,
                'roles' => ['Kasir'],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);

        // UpdateUserRequest: ubah username kasirA menjadi username superadminA (toko sama) -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/users/{$this->cashierA->id}", [
                'name' => 'Kasir Alpha Updated',
                'username' => 'owner_alpha',
                'email' => $this->cashierA->email,
                'roles' => ['Kasir'],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['username']);

        // UpdateUserRequest: update kasirA dengan email & username miliknya sendiri -> 200 OK
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/users/{$this->cashierA->id}", [
                'name' => 'Kasir Alpha Renamed',
                'username' => 'kasir_alpha',
                'email' => $this->cashierA->email,
                'roles' => ['Kasir'],
            ])
            ->assertStatus(200);

        // 3. DeveloperController::updateStore: duplikat owner_email -> 422 (bukan 500)
        $this->actingAs($this->developer, 'sanctum')
            ->putJson("/api/v1/developer/stores/{$this->storeA->id}", [
                'store_name' => 'Toko Alpha Edited',
                'owner_email' => $this->superadminB->email,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['owner_email']);

        // DeveloperController::updateStore: mempertahankan owner_email milik sendiri -> 200 OK
        $this->actingAs($this->developer, 'sanctum')
            ->putJson("/api/v1/developer/stores/{$this->storeA->id}", [
                'store_name' => 'Toko Alpha Edited',
                'owner_email' => $this->superadminA->email,
            ])
            ->assertStatus(200);
    }

    #[Test]
    public function svg_product_image_upload_is_rejected_with_422(): void
    {
        Storage::fake('public');

        $svgFile = UploadedFile::fake()->createWithContent(
            'malicious.svg',
            '<svg xmlns="http://www.w3.org/2000/svg"><script>alert("xss")</script></svg>'
        );

        // StoreProductRequest menolak .svg -> 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->post('/api/v1/products', [
                'name' => 'Produk SVG',
                'price' => 15000,
                'cost' => 8000,
                'image' => $svgFile,
            ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['image']);

        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Produk Normal',
            'price' => 15000,
            'cost' => 8000,
            'stock' => 5,
        ]);

        // UpdateProductRequest menolak .svg -> 422
        $svgUpdateFile = UploadedFile::fake()->createWithContent(
            'malicious-update.svg',
            '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'
        );

        $this->actingAs($this->superadminA, 'sanctum')
            ->post("/api/v1/products/{$product->id}", [
                '_method' => 'PUT',
                'name' => 'Produk Normal Updated',
                'image' => $svgUpdateFile,
            ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['image']);

        // Gambar PNG valid tetap diterima -> 201
        $tinyPng = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
        $pngFile = UploadedFile::fake()->createWithContent('valid.png', $tinyPng);

        $this->actingAs($this->superadminA, 'sanctum')
            ->post('/api/v1/products', [
                'name' => 'Produk PNG Valid',
                'price' => 18000,
                'cost' => 9000,
                'image' => $pngFile,
            ], ['Accept' => 'application/json'])
            ->assertStatus(201);
    }

    #[Test]
    public function voucher_validation_handles_null_valid_from_and_type_switch_to_percent(): void
    {
        // 1. valid_from = null dan valid_to = 2026-12-31 BERHASIL (201)
        $created = $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/vouchers', [
                'code' => 'PROMO-FIXED-50K',
                'type' => 'fixed',
                'value' => 50000,
                'valid_from' => null,
                'valid_to' => '2026-12-31',
                'is_active' => true,
            ])
            ->assertStatus(201)
            ->json('data');

        // Jika valid_from diisi dan valid_to < valid_from -> tetap ditolak 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/vouchers', [
                'code' => 'PROMO-DATE-BAD',
                'type' => 'fixed',
                'value' => 5000,
                'valid_from' => '2026-12-31',
                'valid_to' => '2026-12-01',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['valid_to']);

        // 2. Update voucher fixed (50000) menjadi type = 'percent' TANPA mengirim value -> ditolak 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/vouchers/{$created['id']}", [
                'type' => 'percent',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['value']);

        // Update valid_to tanpa valid_from -> 200 OK
        $this->actingAs($this->superadminA, 'sanctum')
            ->putJson("/api/v1/vouchers/{$created['id']}", [
                'valid_from' => null,
                'valid_to' => '2027-01-31',
            ])
            ->assertStatus(200);
    }

    #[Test]
    public function purchase_return_rejects_duplicate_detail_id_with_422(): void
    {
        $supplier = Supplier::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Supplier Retur',
        ]);

        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Teh Melati',
            'price' => 12000,
            'cost' => 6000,
            'stock' => 20,
        ]);

        $plan = ProductPlanning::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'supplier_id' => $supplier->id,
            'user_id' => $this->superadminA->id,
            'planning_number' => 'PLAN-RET-001',
            'status' => 'completed',
            'payment_status' => 'unpaid',
            'total_amount' => 60000,
        ]);

        $detail = ProductPlanningDetail::create([
            'product_planning_id' => $plan->id,
            'purchasable_id' => $product->id,
            'purchasable_type' => Product::class,
            'quantity' => 10,
            'price_per_unit' => 6000,
            'subtotal' => 60000,
        ]);

        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson("/api/v1/product-plannings/{$plan->id}/returns", [
                'notes' => 'Uji duplikat detail_id',
                'items' => [
                    ['detail_id' => $detail->id, 'quantity' => 2],
                    ['detail_id' => $detail->id, 'quantity' => 3],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['items.0.detail_id', 'items.1.detail_id']);
    }

    #[Test]
    public function capital_deposit_rejects_non_asset_and_foreign_store_accounts_with_422(): void
    {
        $assetA = Account::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'code' => '1101',
            'name' => 'Kas Tunai Alpha',
            'type' => 'Aset',
            'is_system' => true,
        ]);
        Account::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'code' => '3101',
            'name' => 'Modal Pemilik Alpha',
            'type' => 'Ekuitas',
            'is_system' => true,
        ]);
        $expenseA = Account::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'code' => '5102',
            'name' => 'Biaya Operasional Alpha',
            'type' => 'Biaya',
            'is_system' => true,
        ]);
        $assetB = Account::withoutGlobalScopes()->create([
            'store_id' => $this->storeB->id,
            'code' => '1101',
            'name' => 'Kas Tunai Beta',
            'type' => 'Aset',
            'is_system' => true,
        ]);

        // Akun bertipe Biaya milik Toko A ditolak 422 di layer validasi
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/capital-deposits', [
                'account_id' => $expenseA->id,
                'amount' => 100000,
                'type' => 'capital',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['account_id']);

        // Akun bertipe Aset milik Toko B ditolak 422
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/capital-deposits', [
                'account_id' => $assetB->id,
                'amount' => 100000,
                'type' => 'capital',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['account_id']);

        // Akun bertipe Aset milik Toko A BERHASIL (201)
        $this->actingAs($this->superadminA, 'sanctum')
            ->postJson('/api/v1/capital-deposits', [
                'account_id' => $assetA->id,
                'amount' => 100000,
                'type' => 'capital',
            ])
            ->assertStatus(201);
    }

    #[Test]
    public function account_and_setting_form_requests_authorize_both_superadmin_and_developer(): void
    {
        $this->actingAs($this->developer, 'sanctum');
        $this->assertTrue((new StoreAccountRequest())->authorize());
        $this->assertTrue((new UpdateAccountRequest())->authorize());
        $this->assertTrue((new UpdateSettingRequest())->authorize());

        $this->actingAs($this->superadminA, 'sanctum');
        $this->assertTrue((new StoreAccountRequest())->authorize());
        $this->assertTrue((new UpdateAccountRequest())->authorize());
        $this->assertTrue((new UpdateSettingRequest())->authorize());

        $this->actingAs($this->cashierA, 'sanctum');
        $this->assertFalse((new StoreAccountRequest())->authorize());
        $this->assertFalse((new UpdateAccountRequest())->authorize());
        $this->assertFalse((new UpdateSettingRequest())->authorize());
    }
}
