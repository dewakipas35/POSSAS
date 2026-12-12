<?php

namespace Tests\Feature;

use App\Models\JournalEntry;
use App\Models\PayoutRequest;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound3T11IrisStatusSyncTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $developer;
    protected User $superadmin;

    protected function setUp(): void
    {
        parent::setUp();

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->store = Store::first() ?? Store::create([
            'name' => 'Toko T11',
            'slug' => 'toko-t11',
            'code' => 'TOK11',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($this->store);

        $this->developer = User::factory()->create([
            'store_id' => null,
            'username' => 'dev_t11',
            'email' => 'dev.t11@example.com',
            'password' => Hash::make('DevStrong11!'),
        ]);
        $this->developer->assignRole('Developer');

        $this->superadmin = User::factory()->create([
            'store_id' => $this->store->id,
            'username' => 'owner_t11',
            'email' => 'owner.t11@example.com',
            'password' => Hash::make('OwnerStrong11!'),
        ]);
        $this->superadmin->assignRole('Superadmin');

        config([
            'midtrans.iris_api_key' => 'IRIS-LIVE-CREATOR-KEY-T11',
            'midtrans.is_production' => false,
        ]);
    }

    #[Test]
    public function queued_iris_response_stays_processing_without_journals_until_synced_to_completed_or_failed(): void
    {
        $payoutOk = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'amount' => 100000,
            'fee_amount' => 2500,
            'net_amount' => 97500,
            'bank_name' => 'BCA',
            'account_number' => '1234567890',
            'account_holder' => 'Owner T11',
            'status' => 'pending',
            'payout_type' => PayoutRequest::TYPE_PLATFORM_DEVELOPER,
        ]);

        Http::fake([
            'https://app.sandbox.midtrans.com/iris/api/v1/payouts' => Http::response([
                'payouts' => [
                    [
                        'status' => 'queued',
                        'reference_no' => 'IRIS-REF-QUEUED-001',
                    ],
                ],
            ], 201),
            'https://app.sandbox.midtrans.com/iris/api/v1/payouts/IRIS-REF-QUEUED-001' => Http::response([
                'reference_no' => 'IRIS-REF-QUEUED-001',
                'status' => 'completed',
                'amount' => '97500.00',
            ], 200),
        ]);

        // 1. Disburse IRIS mengembalikan status queued -> status DB wajib tetap 'processing', BELUM 'completed' & BELUM ada jurnal
        $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutOk->id}/disburse-iris")
            ->assertOk()
            ->assertJsonPath('data.status', 'processing');

        $payoutOk->refresh();
        $this->assertSame('processing', $payoutOk->status);
        $this->assertSame('IRIS-REF-QUEUED-001', $payoutOk->iris_reference_no);
        $this->assertFalse(
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', PayoutRequest::class)
                ->where('journalable_id', $payoutOk->id)
                ->exists()
        );

        // 2. Sinkronisasi via endpoint -> IRIS mengembalikan completed -> status menjadi completed + jurnal dibukukan sekali
        $this->actingAs($this->developer, 'sanctum')
            ->postJson("/api/v1/developer/payouts/{$payoutOk->id}/sync-iris")
            ->assertOk()
            ->assertJsonPath('data.status', 'completed');

        $payoutOk->refresh();
        $this->assertSame('completed', $payoutOk->status);
        $this->assertTrue(
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', PayoutRequest::class)
                ->where('journalable_id', $payoutOk->id)
                ->exists()
        );

        // 3. Payout lain yang gagal di IRIS -> sync via Artisan command mengubahnya jadi rejected tanpa jurnal
        $payoutFail = PayoutRequest::withoutGlobalScopes()->create([
            'store_id' => $this->store->id,
            'user_id' => $this->superadmin->id,
            'amount' => 50000,
            'fee_amount' => 2500,
            'net_amount' => 47500,
            'bank_name' => 'BCA',
            'account_number' => '9999999999',
            'account_holder' => 'Owner T11',
            'status' => 'processing',
            'payout_type' => PayoutRequest::TYPE_PLATFORM_DEVELOPER,
            'iris_reference_no' => 'IRIS-REF-FAILED-002',
        ]);

        Http::fake([
            'https://app.sandbox.midtrans.com/iris/api/v1/payouts/IRIS-REF-FAILED-002' => Http::response([
                'reference_no' => 'IRIS-REF-FAILED-002',
                'status' => 'failed',
                'error_message' => 'Invalid beneficiary account',
            ], 200),
        ]);

        $exitCode = Artisan::call('payouts:sync-iris');
        $this->assertEquals(0, $exitCode);

        $this->assertSame('rejected', $payoutFail->fresh()->status);
        $this->assertFalse(
            JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', PayoutRequest::class)
                ->where('journalable_id', $payoutFail->id)
                ->exists()
        );
    }
}
