<?php

namespace Tests\Concurrency;

use App\Models\Account;
use App\Models\CashierSession;
use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\PayoutRequest;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\SaleReturn;
use App\Models\SaleReturnDetail;
use App\Models\Setting;
use App\Models\StockMovement;
use App\Models\Store;
use App\Models\User;
use App\Models\Voucher;
use App\Services\StoreInitializerService;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\Test;
use Tests\Support\ParallelRunner;
use Tests\TestCase;

#[Group('mysql-concurrency')]
class MySqlConcurrencyTest extends TestCase
{
    private const ROUNDS = 5;

    private static bool $migrated = false;

    protected function setUp(): void
    {
        parent::setUp();

        $connection = (string) config('database.default');
        $database = (string) config("database.connections.{$connection}.database", '');

        if (!in_array($connection, ['mysql', 'mariadb'], true) || $database === '' || !str_ends_with($database, '_test')) {
            $this->markTestSkipped(
                "MySQL concurrency suite dilewati demi keamanan: wajib DB_CONNECTION=mysql|mariadb dan DB_DATABASE berakhiran '_test' " .
                "(terdeteksi: connection='{$connection}', database='{$database}')."
            );
        }

        if (!self::$migrated) {
            Artisan::call('migrate:fresh', ['--force' => true]);
            self::$migrated = true;
        }
    }

    /**
     * Bersihkan tabel domain antar putaran (tanpa membungkus transaksi, agar proses PHP lain bisa membaca data).
     */
    private function resetState(): array
    {
        DB::statement('SET FOREIGN_KEY_CHECKS=0');

        $tables = [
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
            'payment_methods',
            'accounts',
            'expense_categories',
            'settings',
            'personal_access_tokens',
            'password_reset_tokens',
            'model_has_roles',
            'users',
            'stores',
            'cache',
            'cache_locks',
            'activity_log',
        ];

        foreach ($tables as $table) {
            if (Schema::hasTable($table)) {
                DB::table($table)->truncate();
            }
        }

        DB::statement('SET FOREIGN_KEY_CHECKS=1');

        $this->seed(RoleSeeder::class);

        $store = Store::create([
            'name' => 'Toko Konkurensi',
            'slug' => 'toko-konkurensi',
            'code' => 'CONC01',
            'status' => 'active',
            'tax_rate_percent' => 11.00,
            'payout_bank_name' => 'BCA',
            'payout_account_number' => '1234567890',
            'payout_account_holder' => 'Pemilik Konkurensi',
        ]);

        app(StoreInitializerService::class)->initializeStore($store);

        $superadmin = User::factory()->create([
            'store_id' => $store->id,
            'username' => 'owner_conc',
            'email' => 'owner.conc@example.com',
            'password' => Hash::make('OwnerStrong123!'),
        ]);
        $superadmin->assignRole('Superadmin');

        $cashier1 = User::factory()->create([
            'store_id' => $store->id,
            'username' => 'kasir1_conc',
            'email' => 'kasir1.conc@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $cashier1->assignRole('Kasir');

        $cashier2 = User::factory()->create([
            'store_id' => $store->id,
            'username' => 'kasir2_conc',
            'email' => 'kasir2.conc@example.com',
            'password' => Hash::make('Kasir123'),
        ]);
        $cashier2->assignRole('Kasir');

        $dev1 = User::factory()->create([
            'store_id' => null,
            'username' => 'dev1_conc',
            'email' => 'dev1.conc@example.com',
            'password' => Hash::make('DevStrong123!'),
        ]);
        $dev1->assignRole('Developer');

        $dev2 = User::factory()->create([
            'store_id' => null,
            'username' => 'dev2_conc',
            'email' => 'dev2.conc@example.com',
            'password' => Hash::make('DevStrong123!'),
        ]);
        $dev2->assignRole('Developer');

        $cashMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('system_code', PaymentMethod::SYSTEM_CODE_CASH)
            ->firstOrFail();

        $gatewayMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('system_code', PaymentMethod::SYSTEM_CODE_QRIS_MIDTRANS)
            ->firstOrFail();

        return compact('store', 'superadmin', 'cashier1', 'cashier2', 'dev1', 'dev2', 'cashMethod', 'gatewayMethod');
    }

    #[Test]
    public function s1_last_stock_parallel_cash_sales_allows_only_one_sale(): void
    {
        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            $product = Product::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'name' => "Barang Langka R{$round}",
                'price' => 25000,
                'cost' => 10000,
                'stock' => 1,
            ]);

            CashierSession::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier1']->id,
                'opening_balance' => 100000,
                'status' => 'open',
                'opened_at' => now(),
            ]);
            CashierSession::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier2']->id,
                'opening_balance' => 100000,
                'status' => 'open',
                'opened_at' => now(),
            ]);

            $token1 = $ctx['cashier1']->createToken('s1-c1')->plainTextToken;
            $token2 = $ctx['cashier2']->createToken('s1-c2')->plainTextToken;

            $results = ParallelRunner::run([
                [
                    'action' => 's1_cash_sale_c1',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/sales',
                        'bearer_token' => $token1,
                        'body' => [
                            'payment_method_id' => $ctx['cashMethod']->id,
                            'details' => [['product_id' => $product->id, 'quantity' => 1]],
                        ],
                    ],
                ],
                [
                    'action' => 's1_cash_sale_c2',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/sales',
                        'bearer_token' => $token2,
                        'body' => [
                            'payment_method_id' => $ctx['cashMethod']->id,
                            'details' => [['product_id' => $product->id, 'quantity' => 1]],
                        ],
                    ],
                ],
            ]);

            $statuses = array_column($results, 'status');
            sort($statuses);

            $this->assertSame([201, 422], $statuses, "S1 putaran #{$round}: status tidak sesuai: " . json_encode($results));
            $this->assertSame(0, (int) $product->fresh()->stock, "S1 putaran #{$round}: stok akhir harus 0");
            $this->assertSame(1, Sale::withoutGlobalScopes()->count(), "S1 putaran #{$round}: harus tepat 1 sale");
            $this->assertSame(
                1,
                StockMovement::withoutGlobalScopes()->where('movement_type', 'OUT')->count(),
                "S1 putaran #{$round}: harus tepat 1 StockMovement OUT"
            );

            $debit = round((float) JournalEntry::withoutGlobalScopes()->sum('debit'), 2);
            $credit = round((float) JournalEntry::withoutGlobalScopes()->sum('credit'), 2);
            $this->assertEquals($debit, $credit, "S1 putaran #{$round}: jurnal tidak seimbang (D={$debit}, K={$credit})");
        }
    }

    #[Test]
    public function s2_voucher_max_uses_one_parallel_sales_allows_only_one(): void
    {
        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            $product = Product::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'name' => "Kopi Voucher R{$round}",
                'price' => 30000,
                'cost' => 10000,
                'stock' => 20,
            ]);

            Voucher::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'code' => 'SATUKALI',
                'type' => 'fixed',
                'value' => 5000,
                'max_uses' => 1,
                'is_active' => true,
            ]);

            CashierSession::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier1']->id,
                'opening_balance' => 100000,
                'status' => 'open',
                'opened_at' => now(),
            ]);
            CashierSession::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier2']->id,
                'opening_balance' => 100000,
                'status' => 'open',
                'opened_at' => now(),
            ]);

            $token1 = $ctx['cashier1']->createToken('s2-c1')->plainTextToken;
            $token2 = $ctx['cashier2']->createToken('s2-c2')->plainTextToken;

            $results = ParallelRunner::run([
                [
                    'action' => 's2_voucher_c1',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/sales',
                        'bearer_token' => $token1,
                        'body' => [
                            'payment_method_id' => $ctx['cashMethod']->id,
                            'voucher_code' => 'SATUKALI',
                            'details' => [['product_id' => $product->id, 'quantity' => 1]],
                        ],
                    ],
                ],
                [
                    'action' => 's2_voucher_c2',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/sales',
                        'bearer_token' => $token2,
                        'body' => [
                            'payment_method_id' => $ctx['cashMethod']->id,
                            'voucher_code' => 'SATUKALI',
                            'details' => [['product_id' => $product->id, 'quantity' => 1]],
                        ],
                    ],
                ],
            ]);

            $statuses = array_column($results, 'status');
            sort($statuses);

            $this->assertSame([201, 422], $statuses, "S2 putaran #{$round}: status tidak sesuai: " . json_encode($results));
            $this->assertSame(
                1,
                Sale::withoutGlobalScopes()->where('voucher_code', 'SATUKALI')->count(),
                "S2 putaran #{$round}: voucher max_uses=1 terpakai lebih dari 1 kali"
            );
        }
    }

    #[Test]
    public function s3_midtrans_four_parallel_duplicate_settlement_webhooks_deduct_stock_and_post_journals_once(): void
    {
        $globalKey = 'Mid-server-CONC-S3-GLOBAL';

        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            Setting::withoutGlobalScopes()->updateOrCreate(
                ['store_id' => null, 'key' => 'midtrans_server_key'],
                ['value' => $globalKey]
            );
            Setting::withoutGlobalScopes()->updateOrCreate(
                ['store_id' => null, 'key' => 'midtrans_is_production'],
                ['value' => 'false']
            );

            $product = Product::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'name' => "Latte S3 R{$round}",
                'price' => 25000,
                'cost' => 10000,
                'stock' => 10,
            ]);

            $orderId = "POS-S3-R{$round}";
            $sale = Sale::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier1']->id,
                'payment_method_id' => $ctx['gatewayMethod']->id,
                'total_amount' => 50000,
                'discount_amount' => 0,
                'tax_amount' => 0,
                'final_amount' => 50000,
                'payment_status' => 'pending',
                'gateway_type' => 'platform_developer',
                'midtrans_order_id' => $orderId,
            ]);
            SaleDetail::create([
                'sale_id' => $sale->id,
                'product_id' => $product->id,
                'quantity' => 2,
                'price_per_unit' => 25000,
                'subtotal' => 50000,
                'cost_per_unit' => 10000,
            ]);

            $sig = hash('sha512', $orderId . '200' . '50000.00' . $globalKey);
            $tasks = [];
            for ($i = 1; $i <= 4; $i++) {
                $tasks[] = [
                    'action' => "s3_webhook_{$i}",
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/midtrans/callback',
                        'http_fake_mode' => 'midtrans_settlement',
                        'fake_order_id' => $orderId,
                        'fake_gross_amount' => '50000.00',
                        'fake_transaction_id' => "TRX-S3-R{$round}",
                        'body' => [
                            'order_id' => $orderId,
                            'status_code' => '200',
                            'gross_amount' => '50000.00',
                            'signature_key' => $sig,
                            'transaction_status' => 'settlement',
                            'transaction_id' => "TRX-S3-R{$round}",
                            'payment_type' => 'qris',
                        ],
                    ],
                ];
            }

            $results = ParallelRunner::run($tasks, 2.0);
            foreach ($results as $r) {
                $this->assertGreaterThanOrEqual(200, $r['status'], "S3 putaran #{$round}: " . json_encode($results));
                $this->assertLessThan(300, $r['status'], "S3 putaran #{$round}: " . json_encode($results));
            }

            $this->assertSame('paid', $sale->fresh()->payment_status, "S3 putaran #{$round}");
            $this->assertSame(8, (int) $product->fresh()->stock, "S3 putaran #{$round}: stok terpotong lebih dari sekali");
            $this->assertSame(
                1,
                StockMovement::withoutGlobalScopes()
                    ->where('sourceable_type', Sale::class)
                    ->where('sourceable_id', $sale->id)
                    ->where('movement_type', 'OUT')
                    ->count(),
                "S3 putaran #{$round}: StockMovement OUT harus tepat 1"
            );

            $journals = JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', Sale::class)
                ->where('journalable_id', $sale->id)
                ->get();
            // 1102 (net) + 5102 (fee) + 4101 (revenue) + 5101 (HPP) + 1103 (persediaan) = 5 baris (tidak boleh 10+)
            $this->assertLessThanOrEqual(6, $journals->count(), "S3 putaran #{$round}: jurnal ganda ({$journals->count()} baris)");
            $this->assertEquals(
                round((float) $journals->sum('debit'), 2),
                round((float) $journals->sum('credit'), 2),
                "S3 putaran #{$round}: jurnal tidak seimbang"
            );
        }
    }

    #[Test]
    public function s4_midtrans_settlement_vs_cashier_cancel_never_ends_cancelled_silently(): void
    {
        $globalKey = 'Mid-server-CONC-S4-GLOBAL';

        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            Setting::withoutGlobalScopes()->updateOrCreate(
                ['store_id' => null, 'key' => 'midtrans_server_key'],
                ['value' => $globalKey]
            );
            Setting::withoutGlobalScopes()->updateOrCreate(
                ['store_id' => null, 'key' => 'midtrans_is_production'],
                ['value' => 'false']
            );

            $product = Product::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'name' => "Matcha S4 R{$round}",
                'price' => 40000,
                'cost' => 15000,
                'stock' => 5,
            ]);

            $orderId = "POS-S4-R{$round}";
            $sale = Sale::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier1']->id,
                'payment_method_id' => $ctx['gatewayMethod']->id,
                'total_amount' => 40000,
                'discount_amount' => 0,
                'tax_amount' => 0,
                'final_amount' => 40000,
                'payment_status' => 'pending',
                'gateway_type' => 'platform_developer',
                'midtrans_order_id' => $orderId,
            ]);
            SaleDetail::create([
                'sale_id' => $sale->id,
                'product_id' => $product->id,
                'quantity' => 1,
                'price_per_unit' => 40000,
                'subtotal' => 40000,
                'cost_per_unit' => 15000,
            ]);

            $sig = hash('sha512', $orderId . '200' . '40000.00' . $globalKey);
            $cashierToken = $ctx['cashier1']->createToken('s4-cancel')->plainTextToken;

            $results = ParallelRunner::run([
                [
                    'action' => 's4_cashier_cancel',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => "/api/v1/sales/{$sale->id}/cancel",
                        'bearer_token' => $cashierToken,
                        'http_fake_mode' => 'midtrans_cancel_ok',
                        'fake_order_id' => $orderId,
                        'body' => [],
                    ],
                ],
                [
                    'action' => 's4_webhook_settlement',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/midtrans/callback',
                        'http_fake_mode' => 'midtrans_settlement',
                        'fake_order_id' => $orderId,
                        'fake_gross_amount' => '40000.00',
                        'fake_transaction_id' => "TRX-S4-R{$round}",
                        'body' => [
                            'order_id' => $orderId,
                            'status_code' => '200',
                            'gross_amount' => '40000.00',
                            'signature_key' => $sig,
                            'transaction_status' => 'settlement',
                            'transaction_id' => "TRX-S4-R{$round}",
                            'payment_type' => 'qris',
                        ],
                    ],
                ],
            ]);

            $finalStatus = $sale->fresh()->payment_status;
            $this->assertContains(
                $finalStatus,
                ['paid', 'needs_reconciliation'],
                "S4 putaran #{$round}: status akhir '{$finalStatus}' melanggar kontrak (results: " . json_encode($results) . ')'
            );
            $this->assertGreaterThanOrEqual(0, (int) $product->fresh()->stock, "S4 putaran #{$round}: stok negatif");

            $journals = JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', Sale::class)
                ->where('journalable_id', $sale->id)
                ->get();
            if ($finalStatus === 'paid') {
                $this->assertLessThanOrEqual(6, $journals->count(), "S4 putaran #{$round}: jurnal ganda");
                $this->assertEquals(
                    round((float) $journals->sum('debit'), 2),
                    round((float) $journals->sum('credit'), 2)
                );
            } else {
                $this->assertSame(0, $journals->count(), "S4 putaran #{$round}: needs_reconciliation tidak boleh punya jurnal");
            }
        }
    }

    #[Test]
    public function s5_parallel_payout_requests_for_exact_balance_allows_only_one(): void
    {
        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            // 1 sale platform dengan saldo bersih tersedia TEPAT Rp 100.000 (101.000 - 700 MDR - 300 fee)
            Sale::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier1']->id,
                'payment_method_id' => $ctx['gatewayMethod']->id,
                'total_amount' => 101000,
                'discount_amount' => 0,
                'tax_amount' => 0,
                'final_amount' => 101000,
                'mdr_fee_amount' => 700,
                'platform_fee_amount' => 300,
                'payment_status' => 'paid',
                'gateway_type' => 'platform_developer',
                'midtrans_order_id' => "POS-S5-R{$round}",
                'midtrans_transaction_id' => "TRX-S5-R{$round}",
            ]);

            $token1 = $ctx['superadmin']->createToken('s5-p1')->plainTextToken;
            $token2 = $ctx['superadmin']->createToken('s5-p2')->plainTextToken;

            $results = ParallelRunner::run([
                [
                    'action' => 's5_payout_1',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/payouts/request',
                        'bearer_token' => $token1,
                        'body' => ['amount' => 100000],
                    ],
                ],
                [
                    'action' => 's5_payout_2',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/payouts/request',
                        'bearer_token' => $token2,
                        'body' => ['amount' => 100000],
                    ],
                ],
            ]);

            $statuses = array_column($results, 'status');
            sort($statuses);

            $this->assertSame([201, 422], $statuses, "S5 putaran #{$round}: " . json_encode($results));
            $this->assertSame(1, PayoutRequest::withoutGlobalScopes()->count(), "S5 putaran #{$round}: payout ganda dibuat");
            $activeSum = (float) PayoutRequest::withoutGlobalScopes()
                ->whereIn('status', ['pending', 'processing', 'completed', 'needs_reconciliation'])
                ->sum('amount');
            $this->assertLessThanOrEqual(100000.0, $activeSum, "S5 putaran #{$round}: total payout melebihi saldo");
        }
    }

    #[Test]
    public function s6_parallel_iris_disbursement_calls_iris_api_exactly_once(): void
    {
        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            $payout = PayoutRequest::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['superadmin']->id,
                'amount' => 100000,
                'fee_amount' => 2500,
                'net_amount' => 97500,
                'bank_name' => 'BCA',
                'account_number' => '1234567890',
                'account_holder' => 'Pemilik Konkurensi',
                'status' => 'pending',
                'payout_type' => PayoutRequest::TYPE_PLATFORM_DEVELOPER,
            ]);

            $devToken1 = $ctx['dev1']->createToken('s6-d1')->plainTextToken;
            $devToken2 = $ctx['dev2']->createToken('s6-d2')->plainTextToken;

            $irisCfg = [
                'midtrans.iris_api_key' => 'IRIS-CONC-LIVE-KEY-S6',
                'midtrans.is_production' => false,
            ];

            $results = ParallelRunner::run([
                [
                    'action' => 's6_disburse_dev1',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => "/api/v1/developer/payouts/{$payout->id}/disburse-iris",
                        'bearer_token' => $devToken1,
                        'config' => $irisCfg,
                        'http_fake_mode' => 'iris_queued',
                        'fake_iris_ref' => "IRIS-S6-R{$round}",
                        'body' => [],
                    ],
                ],
                [
                    'action' => 's6_disburse_dev2',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => "/api/v1/developer/payouts/{$payout->id}/disburse-iris",
                        'bearer_token' => $devToken2,
                        'config' => $irisCfg,
                        'http_fake_mode' => 'iris_queued',
                        'fake_iris_ref' => "IRIS-S6-R{$round}",
                        'body' => [],
                    ],
                ],
            ]);

            $statuses = array_column($results, 'status');
            sort($statuses);
            $totalIrisCalls = array_sum(array_column($results, 'iris_http_calls'));

            $this->assertSame([200, 422], $statuses, "S6 putaran #{$round}: " . json_encode($results));
            $this->assertSame(1, $totalIrisCalls, "S6 putaran #{$round}: IRIS HTTP API dipanggil {$totalIrisCalls} kali!");

            $payout->refresh();
            $this->assertSame('processing', $payout->status, "S6 putaran #{$round}");
            $this->assertSame("IRIS-PAYOUT-{$payout->id}", $payout->idempotency_key, "S6 putaran #{$round}");
        }
    }

    #[Test]
    public function s7_parallel_open_cashier_session_creates_only_one_open_session(): void
    {
        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            $token1 = $ctx['cashier1']->createToken('s7-1')->plainTextToken;
            $token2 = $ctx['cashier1']->createToken('s7-2')->plainTextToken;

            $results = ParallelRunner::run([
                [
                    'action' => 's7_open_1',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/cashier-sessions/open',
                        'bearer_token' => $token1,
                        'body' => ['opening_balance' => 150000],
                    ],
                ],
                [
                    'action' => 's7_open_2',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/cashier-sessions/open',
                        'bearer_token' => $token2,
                        'body' => ['opening_balance' => 150000],
                    ],
                ],
            ]);

            $statuses = array_column($results, 'status');
            sort($statuses);

            $openCount = CashierSession::withoutGlobalScopes()
                ->where('user_id', $ctx['cashier1']->id)
                ->where('status', 'open')
                ->count();

            $this->assertSame([201, 409], $statuses, "S7 putaran #{$round}: " . json_encode($results));
            $this->assertSame(1, $openCount, "S7 putaran #{$round}: terdapat {$openCount} sesi terbuka untuk user yang sama");
        }
    }

    #[Test]
    public function s8_parallel_full_sale_returns_do_not_exceed_sold_quantity_or_over_restore_stock(): void
    {
        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            // Stok awal 10, terjual 2 -> stok saat ini 8, kas 1101 memiliki saldo cukup untuk refund 50.000
            $product = Product::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'name' => "Roti Retur S8 R{$round}",
                'price' => 25000,
                'cost' => 10000,
                'stock' => 8,
            ]);

            $cashAccount = Account::withoutGlobalScopes()
                ->where('store_id', $ctx['store']->id)
                ->where('code', '1101')
                ->firstOrFail();
            $revenueAccount = Account::withoutGlobalScopes()
                ->where('store_id', $ctx['store']->id)
                ->where('code', '4101')
                ->firstOrFail();

            $session1 = CashierSession::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier1']->id,
                'opening_balance' => 200000,
                'status' => 'open',
                'opened_at' => now(),
            ]);
            CashierSession::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier2']->id,
                'opening_balance' => 200000,
                'status' => 'open',
                'opened_at' => now(),
            ]);

            $sale = Sale::withoutGlobalScopes()->create([
                'store_id' => $ctx['store']->id,
                'user_id' => $ctx['cashier1']->id,
                'cashier_session_id' => $session1->id,
                'payment_method_id' => $ctx['cashMethod']->id,
                'total_amount' => 50000,
                'discount_amount' => 0,
                'tax_amount' => 0,
                'final_amount' => 50000,
                'payment_status' => 'paid',
            ]);
            SaleDetail::create([
                'sale_id' => $sale->id,
                'product_id' => $product->id,
                'quantity' => 2,
                'price_per_unit' => 25000,
                'subtotal' => 50000,
                'cost_per_unit' => 10000,
            ]);

            // Saldo kas awal agar pemeriksaan saldo 1101 lulus
            JournalEntry::create([
                'store_id' => $ctx['store']->id,
                'account_id' => $cashAccount->id,
                'date' => now(),
                'debit' => 50000,
                'credit' => 0,
                'description' => "Seed Penjualan S8 #{$sale->id}",
                'journalable_type' => Sale::class,
                'journalable_id' => $sale->id,
            ]);
            JournalEntry::create([
                'store_id' => $ctx['store']->id,
                'account_id' => $revenueAccount->id,
                'date' => now(),
                'debit' => 0,
                'credit' => 50000,
                'description' => "Seed Penjualan S8 #{$sale->id}",
                'journalable_type' => Sale::class,
                'journalable_id' => $sale->id,
            ]);

            $token1 = $ctx['cashier1']->createToken('s8-r1')->plainTextToken;
            $token2 = $ctx['cashier2']->createToken('s8-r2')->plainTextToken;

            $results = ParallelRunner::run([
                [
                    'action' => 's8_return_1',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => "/api/v1/sales/{$sale->id}/returns",
                        'bearer_token' => $token1,
                        'body' => [
                            'details' => [['product_id' => $product->id, 'quantity' => 2]],
                            'notes' => 'Retur paralel kasir 1',
                        ],
                    ],
                ],
                [
                    'action' => 's8_return_2',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => "/api/v1/sales/{$sale->id}/returns",
                        'bearer_token' => $token2,
                        'body' => [
                            'details' => [['product_id' => $product->id, 'quantity' => 2]],
                            'notes' => 'Retur paralel kasir 2',
                        ],
                    ],
                ],
            ]);

            $statuses = array_column($results, 'status');
            sort($statuses);
            $totalReturnedQty = (int) SaleReturnDetail::sum('quantity');

            $this->assertSame([201, 422], $statuses, "S8 putaran #{$round}: " . json_encode($results));
            $this->assertLessThanOrEqual(2, $totalReturnedQty, "S8 putaran #{$round}: total retur {$totalReturnedQty} melebihi qty terjual 2");
            $this->assertSame(10, (int) $product->fresh()->stock, "S8 putaran #{$round}: stok bertambah melebihi semestinya");

            $returnJournals = JournalEntry::withoutGlobalScopes()
                ->where('journalable_type', SaleReturn::class)
                ->get();
            $this->assertEquals(
                round((float) $returnJournals->sum('debit'), 2),
                round((float) $returnJournals->sum('credit'), 2),
                "S8 putaran #{$round}: jurnal retur tidak seimbang"
            );
        }
    }

    #[Test]
    public function s9_parallel_ten_reset_otp_guesses_enforce_strict_5_attempt_limit_without_race(): void
    {
        // CATATAN AUDIT:
        // Jika test ini gagal pada MySQL dengan lebih dari 5 respons 422 (atau OTP masih bisa dipakai sesudah 10 tebakan salah),
        // itu menandakan race condition nyata pada counter percobaan OTP (read-modify-write Cache::get + Cache::put non-atomik
        // di AuthController::verifyOrFailResetOtp()). Sesuai aturan audit, jangan ubah kode produksi diam-diam.
        for ($round = 1; $round <= self::ROUNDS; $round++) {
            $ctx = $this->resetState();

            $resetToken = "CONC_OTP_TOKEN_R{$round}_" . bin2hex(random_bytes(8));
            $resetKey = $ctx['superadmin']->email;
            $validOtp = '654321';

            Cache::put("reset_token_{$resetToken}", $resetKey, 900);
            Cache::put("reset_token_otp_{$resetToken}", $validOtp, 900);
            Cache::forget("reset_token_attempts_{$resetToken}");

            $tasks = [];
            for ($i = 1; $i <= 10; $i++) {
                $tasks[] = [
                    'action' => "s9_otp_guess_{$i}",
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/auth/verify-reset-otp',
                        // IP unik agar tidak tertutup route throttle dan benar-benar menguji counter OTP di AuthController
                        'ip' => "10.0.9.{$i}",
                        'body' => [
                            'reset_token' => $resetToken,
                            'otp' => '000000',
                        ],
                    ],
                ];
            }

            $results = ParallelRunner::run($tasks, 2.5);
            $statuses = array_column($results, 'status');
            $count422 = count(array_filter($statuses, fn ($s) => $s === 422));
            $count429 = count(array_filter($statuses, fn ($s) => $s === 429));

            // Maksimal 4 respons 422 (percobaan 1..4) dan percobaan ke-5 mengembalikan 429 + menghanguskan OTP.
            // Jadi jumlah respons 422 TIDAK BOLEH melebihi 4 (maksimal 5 tebakan dievaluasi sebelum hangus).
            $this->assertLessThanOrEqual(
                4,
                $count422,
                "S9 putaran #{$round}: RACE CONDITION! {$count422} tebakan mendapat 422 (429={$count429}, statuses=" . json_encode($statuses) . ')'
            );
            $this->assertGreaterThanOrEqual(
                1,
                $count429,
                "S9 putaran #{$round}: batas 5 percobaan tidak pernah memicu 429 (statuses=" . json_encode($statuses) . ')'
            );

            // Setelah 10 tebakan salah, OTP asli wajib sudah hangus!
            $afterCheck = ParallelRunner::run([
                [
                    'action' => 's9_valid_otp_after_lockout',
                    'payload' => [
                        'method' => 'POST',
                        'uri' => '/api/v1/auth/verify-reset-otp',
                        'ip' => '10.0.9.99',
                        'body' => [
                            'reset_token' => $resetToken,
                            'otp' => $validOtp,
                        ],
                    ],
                ],
            ], 0.3);

            $this->assertNotSame(
                200,
                $afterCheck[0]['status'],
                "S9 putaran #{$round}: OTP asli masih diterima (200) padahal sudah 10 tebakan salah! (attempts=" .
                var_export(Cache::get("reset_token_attempts_{$resetToken}"), true) . ')'
            );
        }
    }
}
