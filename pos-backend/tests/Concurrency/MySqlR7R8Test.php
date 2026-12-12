<?php

namespace Tests\Concurrency;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Category;
use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\PayoutRequest;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\SaleReturn;
use App\Models\Setting;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\Test;
use Tests\Support\ParallelRunner;
use Tests\TestCase;

#[Group('mysql-concurrency')]
#[Group('mysql')]
class MySqlR7R8Test extends TestCase
{
    private static bool $migrated = false;

    private string $globalKey = 'Mid-server-MYSQL-R7R8';

    protected function setUp(): void
    {
        parent::setUp();

        $connection = (string) config('database.default');
        $database = (string) config("database.connections.{$connection}.database", '');

        if (!in_array($connection, ['mysql', 'mariadb'], true) || $database === '' || !str_ends_with($database, '_test')) {
            $this->markTestSkipped(
                "MySQL R7/R8 suite dilewati demi keamanan: wajib DB_CONNECTION=mysql|mariadb dan DB_DATABASE berakhiran '_test' " .
                "(terdeteksi: connection='{$connection}', database='{$database}')."
            );
        }

        if (!self::$migrated) {
            Artisan::call('migrate:fresh', ['--force' => true]);
            self::$migrated = true;
        }
    }

    private function resetState(): array
    {
        DB::statement('SET FOREIGN_KEY_CHECKS=0');
        foreach ([
            'sale_return_details',
            'sale_returns',
            'sale_details',
            'sales',
            'stock_movements',
            'stock_adjustments',
            'journal_entries',
            'payout_requests',
            'cashier_sessions',
            'vouchers',
            'products',
            'categories',
            'payment_methods',
            'accounts',
            'expense_categories',
            'settings',
            'personal_access_tokens',
            'model_has_roles',
            'users',
            'stores',
            'cache',
            'cache_locks',
            'activity_log',
        ] as $table) {
            if (Schema::hasTable($table)) {
                DB::table($table)->truncate();
            }
        }
        DB::statement('SET FOREIGN_KEY_CHECKS=1');

        (new RoleSeeder())->run();

        $store = Store::withoutGlobalScopes()->create([
            'name' => 'Toko MySQL R7R8',
            'slug' => 'toko-mysql-r7r8',
            'code' => 'TMR78',
            'status' => 'active',
            'tax_rate_percent' => 11,
            'payout_bank_name' => 'BCA',
            'payout_account_number' => '1234567890',
            'payout_account_holder' => 'Owner MySQL R7R8',
        ]);
        app(StoreInitializerService::class)->initializeStore($store);

        $superadmin = User::factory()->create([
            'store_id' => $store->id,
            'username' => 'owner_mysql_r78',
            'email' => 'owner.mysql.r78@example.com',
            'password' => Hash::make('OwnerMySql78!'),
        ]);
        $superadmin->assignRole('Superadmin');

        $session = CashierSession::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'opening_balance' => 500000,
            'opened_at' => now()->subMinute(),
            'status' => 'open',
        ]);

        $qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        $category = Category::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'name' => 'Kat MySQL R78',
        ]);

        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'midtrans_server_key'], ['value' => $this->globalKey]);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'midtrans_mdr_percent'], ['value' => '0.7']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_fee_percent'], ['value' => '0.3']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_fee_fixed'], ['value' => '0']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_payout_fee'], ['value' => '2500']);
        Setting::withoutGlobalScopes()->updateOrCreate(['store_id' => null, 'key' => 'platform_min_payout'], ['value' => '10000']);
        config(['midtrans.server_key' => $this->globalKey, 'midtrans.is_production' => false]);
        Cache::forget('system.settings');

        return compact('store', 'superadmin', 'session', 'qrisMethod', 'category');
    }

    private function sig(string $orderId, string $statusCode, string $gross): string
    {
        return hash('sha512', $orderId . $statusCode . $gross . $this->globalKey);
    }

    private function assertSaleAndPayoutInvariants(Store $store, Sale $sale): void
    {
        $sale->refresh();
        $returnIds = $sale->returns()->withoutGlobalScopes()->pluck('id')->all();

        $entries = JournalEntry::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where(function ($q) use ($sale, $returnIds) {
                $q->where(fn ($sq) => $sq->where('journalable_type', Sale::class)->where('journalable_id', $sale->id));
                if (!empty($returnIds)) {
                    $q->orWhere(fn ($sq) => $sq->where('journalable_type', SaleReturn::class)->whereIn('journalable_id', $returnIds));
                }
            })
            ->get();

        $this->assertEqualsWithDelta((float) $entries->sum('debit'), (float) $entries->sum('credit'), 0.01);

        $bankCashIds = Account::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->whereIn('code', ['1101', '1102'])
            ->pluck('id')
            ->all();
        $totalBankCashCredits = round((float) $entries->whereIn('account_id', $bankCashIds)->sum('credit'), 2);
        $this->assertLessThanOrEqual(round((float) $sale->final_amount + 0.01, 2), $totalBankCashCredits);

        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1102')->firstOrFail();
        $ledgerBank = round(
            (float) JournalEntry::withoutGlobalScopes()->where('account_id', $bankAccount->id)->sum('debit')
            - (float) JournalEntry::withoutGlobalScopes()->where('account_id', $bankAccount->id)->sum('credit'),
            2
        );
        $summary = $this->getJson('/api/v1/payouts/summary')->assertOk()->json();
        $available = (float) ($summary['financials']['available_balance'] ?? -999999);
        $this->assertEqualsWithDelta(max(0.0, floor($ledgerBank)), $available, 0.01);
    }

    #[Test]
    public function r7_mysql_reconciliation_booked_and_unbooked_preserve_all_accounting_and_payout_invariants(): void
    {
        $ctx = $this->resetState();
        Sanctum::actingAs($ctx['superadmin']);

        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $ctx['store']->id,
            'category_id' => $ctx['category']->id,
            'name' => 'Produk MySQL R7',
            'price' => 50000,
            'cost' => 20000,
            'stock' => 20,
        ]);

        // Baseline sale 200.000
        $baseSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $ctx['store']->id,
            'user_id' => $ctx['superadmin']->id,
            'cashier_session_id' => $ctx['session']->id,
            'payment_method_id' => $ctx['qrisMethod']->id,
            'total_amount' => 200000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 200000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-MY-BASE',
        ]);
        SaleDetail::create([
            'sale_id' => $baseSale->id,
            'product_id' => $product->id,
            'quantity' => 4,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 200000,
        ]);

        // Sale conflict -> mark_refunded (Skenario 2)
        $bookedSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $ctx['store']->id,
            'user_id' => $ctx['superadmin']->id,
            'cashier_session_id' => $ctx['session']->id,
            'payment_method_id' => $ctx['qrisMethod']->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 9910,
            'final_amount' => 100000,
            'payment_status' => 'pending',
            'gateway_type' => 'platform_developer',
            'midtrans_order_id' => 'POS-MY-BOOKED',
        ]);
        SaleDetail::create([
            'sale_id' => $bookedSale->id,
            'product_id' => $product->id,
            'quantity' => 2,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 100000,
        ]);

        Http::fake([
            '*/v2/POS-MY-BASE/status' => Http::response([
                'status_code' => '200',
                'order_id' => 'POS-MY-BASE',
                'transaction_id' => 'TX-MY-BASE',
                'transaction_status' => 'settlement',
                'payment_type' => 'qris',
                'gross_amount' => '200000.00',
            ], 200),
            '*/v2/POS-MY-BOOKED/status' => Http::sequence()
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-MY-BOOKED',
                    'transaction_id' => 'TX-MY-BOOKED',
                    'transaction_status' => 'settlement',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                ], 200)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-MY-BOOKED',
                    'transaction_id' => 'TX-MY-BOOKED',
                    'transaction_status' => 'partial_refund',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                    'refund_amount' => '30000.00',
                ], 200)
                ->push([
                    'status_code' => '200',
                    'order_id' => 'POS-MY-BOOKED',
                    'transaction_id' => 'TX-MY-BOOKED',
                    'transaction_status' => 'refund',
                    'payment_type' => 'qris',
                    'gross_amount' => '100000.00',
                    'refund_amount' => '100000.00',
                ], 200),
        ]);

        // Settle base + booked
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-MY-BASE',
            'status_code' => '200',
            'gross_amount' => '200000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-MY-BASE',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-MY-BASE', '200', '200000.00'),
        ])->assertOk();

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-MY-BOOKED',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'settlement',
            'transaction_id' => 'TX-MY-BOOKED',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-MY-BOOKED', '200', '100000.00'),
        ])->assertOk();

        // Partial refund 30k + manual return 50k (1 pcs) + full refund conflict
        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-MY-BOOKED',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'partial_refund',
            'refund_amount' => '30000.00',
            'transaction_id' => 'TX-MY-BOOKED',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-MY-BOOKED', '200', '100000.00'),
        ])->assertOk();

        $this->postJson("/api/v1/sales/{$bookedSale->id}/returns", [
            'details' => [['product_id' => $product->id, 'quantity' => 1]],
            'notes' => 'Retur manual MySQL R7',
        ])->assertCreated();

        $this->postJson('/api/v1/midtrans/callback', [
            'order_id' => 'POS-MY-BOOKED',
            'status_code' => '200',
            'gross_amount' => '100000.00',
            'transaction_status' => 'refund',
            'refund_amount' => '100000.00',
            'transaction_id' => 'TX-MY-BOOKED',
            'payment_type' => 'qris',
            'signature_key' => $this->sig('POS-MY-BOOKED', '200', '100000.00'),
        ])->assertOk();

        // Full refund -> accept_payment ditolak 422
        $this->postJson("/api/v1/sales/{$bookedSale->id}/resolve-reconciliation", [
            'action' => 'accept_payment',
            'note' => 'Tolak accept pada full refund',
        ])->assertStatus(422);

        // mark_refunded -> balik sisa 20k + sisa 1 pcs stok, saldo payout == Buku Besar 1102
        $this->postJson("/api/v1/sales/{$bookedSale->id}/resolve-reconciliation", [
            'action' => 'mark_refunded',
            'note' => 'Resolusi mark_refunded MySQL',
        ])->assertOk();

        $this->assertSame('refunded', $bookedSale->fresh()->payment_status);
        $this->assertEquals(50000.0, (float) $bookedSale->fresh()->gateway_refund_journaled_amount);
        $this->assertEquals(16, $product->fresh()->stock); // 20 - 4 - 2 + 1 + 1 = 16
        $this->assertSaleAndPayoutInvariants($ctx['store'], $bookedSale);

        // Resolve kedua kali ditolak 422
        $this->postJson("/api/v1/sales/{$bookedSale->id}/resolve-reconciliation", [
            'action' => 'mark_refunded',
            'note' => 'Double resolve harus gagal',
        ])->assertStatus(422);
    }

    #[Test]
    public function r8_mysql_parallel_reset_store_vs_request_payout_serializes_cleanly_via_store_lock(): void
    {
        for ($round = 1; $round <= 3; $round++) {
            $ctx = $this->resetState();

            $product = Product::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'category_id' => $ctx['category']->id,
                'name' => "Produk R8 Parallel R{$round}",
                'price' => 100000,
                'cost' => 40000,
                'stock' => 10,
            ]);

            $sale = Sale::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['superadmin']->id,
                'cashier_session_id' => $ctx['session']->id,
                'payment_method_id' => $ctx['qrisMethod']->id,
                'total_amount' => 100000,
                'discount_amount' => 0,
                'tax_amount' => 0,
                'final_amount' => 100000,
                'payment_status' => 'paid',
                'gateway_type' => 'platform_developer',
                'midtrans_order_id' => "POS-R8-PAR-{$round}",
                'midtrans_transaction_id' => "TX-R8-PAR-{$round}",
                'mdr_fee_amount' => 700,
                'platform_fee_amount' => 300,
            ]);

            if (Schema::hasTable('activity_log')) {
                DB::table('activity_log')->insert([
                    'log_name' => 'Sale',
                    'description' => "Seed activity R8 #{$round}",
                    'subject_type' => Sale::class,
                    'subject_id' => $sale->id,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $token1 = $ctx['superadmin']->createToken("r8-payout-{$round}")->plainTextToken;
            $token2 = $ctx['superadmin']->createToken("r8-reset-{$round}")->plainTextToken;

            $results = ParallelRunner::run([
                [
                    'action' => "r8_payout_{$round}",
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/payouts/request',
                        'bearer_token' => $token1,
                        'body' => ['amount' => 50000],
                    ],
                ],
                [
                    'action' => "r8_reset_{$round}",
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/settings/reset-store',
                        'bearer_token' => $token2,
                        'body' => [
                            'current_password' => 'OwnerMySql78!',
                            'mode' => 'transactions_only',
                        ],
                    ],
                ],
            ]);

            $payoutStatus = $results[0]['status'];
            $resetStatus = $results[1]['status'];

            // TIDAK PERNAH BOLEH KEDUANYA SUKSES (201 + 200) -> wajib ter-serialisasi oleh Store::lockForUpdate()!
            $this->assertFalse(
                $payoutStatus === 201 && $resetStatus === 200,
                "R8 putaran #{$round}: race condition! requestPayout (201) dan resetStore (200) sama-sama sukses: " . json_encode($results)
            );

            $pendingCount = PayoutRequest::withoutGlobalScopes()->where('store_id', $ctx['store']->id)->where('status', 'pending')->count();
            $saleCount = Sale::withoutGlobalScopes()->where('store_id', $ctx['store']->id)->count();

            if ($payoutStatus === 201) {
                $this->assertSame(422, $resetStatus, "R8 putaran #{$round}: bila payout 201, reset WAJIB 422.");
                $this->assertSame(1, $pendingCount);
                $this->assertSame(1, $saleCount);
            } else {
                $this->assertSame(200, $resetStatus, "R8 putaran #{$round}: bila payout tidak 201, reset harus 200. Results: " . json_encode($results));
                $this->assertSame(422, $payoutStatus, "R8 putaran #{$round}: bila reset 200 lebih dulu, payout WAJIB 422 (saldo 0).");
                $this->assertSame(0, $pendingCount);
                $this->assertSame(0, $saleCount);
                if (Schema::hasTable('activity_log')) {
                    $this->assertSame(
                        0,
                        DB::table('activity_log')->where('subject_type', Sale::class)->where('subject_id', $sale->id)->count(),
                        "R8 putaran #{$round}: activity_log Sale harus bersih bila reset menang."
                    );
                }
            }
        }
    }
}
