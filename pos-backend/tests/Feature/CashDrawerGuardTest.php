<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\ExpenseCategory;
use App\Models\JournalEntry;
use App\Models\ProductPlanning;
use App\Models\Store;
use App\Models\Supplier;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class CashDrawerGuardTest extends TestCase
{
    use RefreshDatabase;

    protected Store $storeA;
    protected Store $storeB;
    protected User $adminA;
    protected User $kasirA;
    protected User $kasirB;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->storeA = Store::create([
            'name' => 'Toko Guard A',
            'slug' => 'toko-guard-a',
            'code' => 'GRDA01',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->storeA);

        $this->storeB = Store::create([
            'name' => 'Toko Guard B',
            'slug' => 'toko-guard-b',
            'code' => 'GRDB01',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->storeB);

        $this->adminA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'email' => 'admin.guard.a@example.com',
        ]);
        $this->adminA->assignRole('Superadmin');

        $this->kasirA = User::factory()->create([
            'store_id' => $this->storeA->id,
            'email' => 'kasir.guard.a@example.com',
        ]);
        $this->kasirA->assignRole('Kasir');

        $this->kasirB = User::factory()->create([
            'store_id' => $this->storeB->id,
            'email' => 'kasir.guard.b@example.com',
        ]);
        $this->kasirB->assignRole('Kasir');

        // Seed balanced balances for Store A:
        // 1101 Cash = 1,000,000; 1102 Bank = 1,000,000; 4101 Revenue = 1,000,000; 3101 Equity = 900,000; 2102 PPN = 100,000
        $this->seedJournal($this->storeA, '1101', 1000000, 0, 'Seed Kas');
        $this->seedJournal($this->storeA, '1102', 1000000, 0, 'Seed Bank');
        $this->seedJournal($this->storeA, '4101', 0, 1000000, 'Seed Omzet');
        $this->seedJournal($this->storeA, '3101', 0, 900000, 'Seed Modal');
        $this->seedJournal($this->storeA, '2102', 0, 100000, 'Seed PPN');
    }

    private function acc(Store $store, string $code): Account
    {
        return Account::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('code', $code)
            ->firstOrFail();
    }

    private function seedJournal(Store $store, string $code, float $debit, float $credit, string $desc): void
    {
        $acc = $this->acc($store, $code);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $acc->id,
            'journalable_type' => Account::class,
            'journalable_id' => $acc->id,
            'date' => now()->toDateString(),
            'debit' => $debit,
            'credit' => $credit,
            'description' => $desc,
        ]);
    }

    #[Test]
    public function open_cashier_session_blocks_all_admin_1101_outflows_while_allowing_bank_and_cashier_own_expense(): void
    {
        $kas1101 = $this->acc($this->storeA, '1101');
        $bank1102 = $this->acc($this->storeA, '1102');

        $expCat = ExpenseCategory::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Operasional',
        ]);

        $supplier = Supplier::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'name' => 'Supplier A',
        ]);
        $po1 = ProductPlanning::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'supplier_id' => $supplier->id,
            'user_id' => $this->adminA->id,
            'planning_number' => 'PO-GUARD-1',
            'status' => 'completed',
            'payment_status' => 'unpaid',
            'total_amount' => 50000,
        ]);
        $po2 = ProductPlanning::withoutGlobalScopes()->create([
            'store_id' => $this->storeA->id,
            'supplier_id' => $supplier->id,
            'user_id' => $this->adminA->id,
            'planning_number' => 'PO-GUARD-2',
            'status' => 'completed',
            'payment_status' => 'unpaid',
            'total_amount' => 50000,
        ]);

        // Open cashier session for Kasir A
        Sanctum::actingAs($this->kasirA);
        $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 100000])->assertCreated();

        // Kasir A recording expense from own open drawer 1101 -> MUST STILL SUCCEED!
        $this->postJson('/api/v1/expenses', [
            'expense_category_id' => $expCat->id,
            'account_id' => $kas1101->id,
            'amount' => 10000,
            'description' => 'Beli es batu dari laci kasir',
        ])->assertCreated();

        // Switch to Admin A (no own shift, while Kasir A's shift is open)
        Sanctum::actingAs($this->adminA);

        // 1. ProfitAllocation: tarik_tunai & tabung_bank blocked 422; tarik_bank & reinvestasi allowed 200
        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tarik_tunai',
            'amount' => 50000,
        ])->assertStatus(422);

        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tabung_bank',
            'account_id' => $bank1102->id,
            'amount' => 50000,
        ])->assertStatus(422);

        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tarik_bank',
            'account_id' => $bank1102->id,
            'amount' => 50000,
        ])->assertOk();

        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'reinvestasi',
            'amount' => 50000,
        ])->assertOk();

        // 2. CapitalDeposit: tarik (1101) & kas_to_bank (mutasi negative) blocked 422; tarik (1102) & suntik allowed 201
        $this->postJson('/api/v1/capital-deposits', [
            'account_id' => $kas1101->id,
            'type' => 'tarik',
            'amount' => -50000,
            'description' => 'Prive dari 1101',
        ])->assertStatus(422);

        $this->postJson('/api/v1/capital-deposits', [
            'account_id' => $bank1102->id,
            'type' => 'mutasi',
            'amount' => -50000,
            'description' => 'Setor kas laci ke bank',
        ])->assertStatus(422);

        $this->postJson('/api/v1/capital-deposits', [
            'account_id' => $bank1102->id,
            'type' => 'tarik',
            'amount' => -50000,
            'description' => 'Prive dari Bank 1102',
        ])->assertCreated();

        // 3. Expense: Admin from 1101 blocked 422; Admin from Bank 1102 allowed 201
        $this->postJson('/api/v1/expenses', [
            'expense_category_id' => $expCat->id,
            'account_id' => $kas1101->id,
            'amount' => 20000,
            'description' => 'Biaya admin dari 1101',
        ])->assertStatus(422);

        $this->postJson('/api/v1/expenses', [
            'expense_category_id' => $expCat->id,
            'account_id' => $bank1102->id,
            'amount' => 20000,
            'description' => 'Biaya admin dari Bank 1102',
        ])->assertCreated();

        // 4. TaxPayment: from 1101 blocked 422; from Bank 1102 allowed 200
        $this->postJson('/api/v1/tax-payments', [
            'account_id' => $kas1101->id,
            'amount' => 20000,
        ])->assertStatus(422);

        $this->postJson('/api/v1/tax-payments', [
            'account_id' => $bank1102->id,
            'amount' => 20000,
        ])->assertOk();

        // 5. PaymentController::payPurchase: from 1101 blocked 422; from Bank 1102 allowed 200
        $this->postJson("/api/v1/payments/purchase/{$po1->id}", [
            'account_id' => $kas1101->id,
        ])->assertStatus(422);

        $this->postJson("/api/v1/payments/purchase/{$po1->id}", [
            'account_id' => $bank1102->id,
        ])->assertOk();

        // Now close Kasir A's session (expected_cash = 100,000 - 10,000 = 90,000)
        Sanctum::actingAs($this->kasirA);
        $this->postJson('/api/v1/cashier-sessions/close', ['closing_balance' => 90000])->assertOk();

        // Open a session in Store B to prove multi-tenant isolation (Store B's open shift MUST NOT block Store A!)
        $this->seedJournal($this->storeB, '1101', 50000, 0, 'Seed Kas Store B');
        $this->seedJournal($this->storeB, '3101', 0, 50000, 'Seed Modal Store B');
        Sanctum::actingAs($this->kasirB);
        $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 50000])->assertCreated();

        // Switch back to Admin A -> ALL 1101 outflows MUST NOW SUCCEED!
        Sanctum::actingAs($this->adminA);

        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tarik_tunai',
            'amount' => 50000,
        ])->assertOk();

        $this->postJson('/api/v1/profits/allocate', [
            'action_type' => 'tabung_bank',
            'account_id' => $bank1102->id,
            'amount' => 50000,
        ])->assertOk();

        $this->postJson('/api/v1/capital-deposits', [
            'account_id' => $kas1101->id,
            'type' => 'tarik',
            'amount' => -50000,
            'description' => 'Prive setelah shift tutup',
        ])->assertCreated();

        $this->postJson('/api/v1/capital-deposits', [
            'account_id' => $bank1102->id,
            'type' => 'mutasi',
            'amount' => -50000,
            'description' => 'Setor kas ke bank setelah shift tutup',
        ])->assertCreated();

        $this->postJson('/api/v1/expenses', [
            'expense_category_id' => $expCat->id,
            'account_id' => $kas1101->id,
            'amount' => 20000,
            'description' => 'Biaya admin 1101 setelah shift tutup',
        ])->assertCreated();

        $this->postJson('/api/v1/tax-payments', [
            'account_id' => $kas1101->id,
            'amount' => 20000,
        ])->assertOk();

        $this->postJson("/api/v1/payments/purchase/{$po2->id}", [
            'account_id' => $kas1101->id,
        ])->assertOk();
    }

    #[Test]
    public function opening_balance_cannot_exceed_available_cash_1101_and_hides_store_balance_from_cashier(): void
    {
        $adminB = User::factory()->create([
            'store_id' => $this->storeB->id,
            'email' => 'admin.guard.b@example.com',
        ]);
        $adminB->assignRole('Superadmin');

        // Store B starts with Rp 0 in Kas 1101
        // 1. Kasir MUST NOT see exact store cash balance in /available-cash OR /accounts OR 422 message!
        Sanctum::actingAs($this->kasirB);

        $this->getJson('/api/v1/cashier-sessions/available-cash')
            ->assertOk()
            ->assertJsonPath('can_view_cash_balance', false)
            ->assertJsonPath('has_available_cash', false)
            ->assertJsonMissingPath('cash_1101_balance')
            ->assertJsonMissingPath('max_opening_balance');

        $kasirAccounts = $this->getJson('/api/v1/accounts')->assertOk()->json('data');
        $this->assertNotEmpty($kasirAccounts);
        $this->assertArrayNotHasKey('balance', $kasirAccounts[0]);

        // Opening with > 0 when Kas 1101 = Rp 0 MUST be rejected 422 without leaking numeric balance to Kasir!
        $kasirErrRes = $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 100000])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['opening_balance']);
        $this->assertStringNotContainsString('Maksimal: Rp', (string) $kasirErrRes->json('message'));

        // Opening with Rp 0 (cashless) when Kas 1101 = Rp 0 MUST succeed 201!
        $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 0])
            ->assertCreated();
        $this->postJson('/api/v1/cashier-sessions/close', ['closing_balance' => 0])
            ->assertOk();

        // Seed Store B Kas 1101 = Rp 200,000 -> Superadmin CAN see exact balances in /available-cash & /accounts
        $this->seedJournal($this->storeB, '1101', 200000, 0, 'Modal awal B');
        $this->seedJournal($this->storeB, '3101', 0, 200000, 'Modal awal B');

        Sanctum::actingAs($adminB);
        $this->getJson('/api/v1/cashier-sessions/available-cash')
            ->assertOk()
            ->assertJsonPath('can_view_cash_balance', true)
            ->assertJsonPath('cash_1101_balance', 200000)
            ->assertJsonPath('max_opening_balance', 200000);

        $adminAccounts = $this->getJson('/api/v1/accounts')->assertOk()->json('data');
        $this->assertArrayHasKey('balance', $adminAccounts[0]);

        // Kasir B opens with 150,000 (leaves 50,000 unallocated)
        Sanctum::actingAs($this->kasirB);
        $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 150000])
            ->assertCreated();

        // Second cashier in Store B can take at most remaining Rp 50,000 (still without leaking exact balance)
        $kasirB2 = User::factory()->create([
            'store_id' => $this->storeB->id,
            'email' => 'kasir.guard.b2@example.com',
        ]);
        $kasirB2->assignRole('Kasir');
        Sanctum::actingAs($kasirB2);

        $this->getJson('/api/v1/cashier-sessions/available-cash')
            ->assertOk()
            ->assertJsonPath('can_view_cash_balance', false)
            ->assertJsonPath('has_available_cash', true)
            ->assertJsonMissingPath('max_opening_balance');

        $kasir2Err = $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 60000])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['opening_balance']);
        $this->assertStringNotContainsString('50.000', (string) $kasir2Err->json('message'));

        $this->postJson('/api/v1/cashier-sessions/open', ['opening_balance' => 50000])
            ->assertCreated();
    }
}
