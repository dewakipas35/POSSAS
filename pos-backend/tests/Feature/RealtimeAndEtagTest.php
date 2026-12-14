<?php

namespace Tests\Feature;

use App\Events\StoreDataUpdated;
use App\Models\Account;
use App\Models\CashierSession;
use App\Models\Category;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Store;
use App\Models\User;
use App\Support\StoreBroadcaster;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use PHPUnit\Framework\Attributes\Test;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class RealtimeAndEtagTest extends TestCase
{
    use RefreshDatabase;

    protected Store $storeA;
    protected Store $storeB;
    protected User $superadminA;
    protected User $cashierA;
    protected User $superadminB;
    protected User $developer;

    protected function setUp(): void
    {
        parent::setUp();

        // Pastikan konfigurasi Reverb tersedia untuk signing /broadcasting/auth
        Config::set('broadcasting.default', 'reverb');
        Config::set('broadcasting.connections.reverb.key', 'test-reverb-key');
        Config::set('broadcasting.connections.reverb.secret', 'test-reverb-secret');
        Config::set('broadcasting.connections.reverb.app_id', 'test-app-id');
        Broadcast::forgetDrivers();
        require base_path('routes/channels.php');

        Role::firstOrCreate(['name' => 'Developer', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);

        $this->storeA = Store::first() ?? Store::create([
            'name' => 'Toko A',
            'slug' => 'toko-a',
            'status' => 'active',
            'tax_rate_percent' => 11.00,
        ]);

        $this->storeB = Store::create([
            'name' => 'Toko B',
            'slug' => 'toko-b',
            'status' => 'active',
            'tax_rate_percent' => 0.00,
        ]);

        $this->superadminA = User::factory()->create(['store_id' => $this->storeA->id]);
        $this->superadminA->assignRole('Superadmin');

        $this->cashierA = User::factory()->create(['store_id' => $this->storeA->id]);
        $this->cashierA->assignRole('Kasir');

        $this->superadminB = User::factory()->create(['store_id' => $this->storeB->id]);
        $this->superadminB->assignRole('Superadmin');

        $this->developer = User::factory()->create(['store_id' => null]);
        $this->developer->assignRole('Developer');
    }

    #[Test]
    public function store_data_updated_event_matches_frontend_contract(): void
    {
        $event = new StoreDataUpdated(
            storeId: $this->storeA->id,
            eventName: StoreBroadcaster::EVENT_PRODUCT_UPDATED,
            resource: 'products',
            action: 'updated',
            entityId: 42
        );

        $this->assertInstanceOf(ShouldBroadcastNow::class, $event);

        $channel = $event->broadcastOn();
        $this->assertInstanceOf(PrivateChannel::class, $channel);
        $this->assertSame("private-store.{$this->storeA->id}", $channel->name);
        $this->assertSame('product.updated', $event->broadcastAs());

        $payload = $event->broadcastWith();
        $this->assertSame(['store_id', 'resource', 'action', 'id', 'timestamp'], array_keys($payload));
        $this->assertSame($this->storeA->id, $payload['store_id']);
        $this->assertSame('products', $payload['resource']);
        $this->assertSame('updated', $payload['action']);
        $this->assertSame(42, $payload['id']);
        $this->assertIsInt($payload['timestamp']);
    }

    #[Test]
    public function broadcasting_auth_requires_sanctum_bearer_token_without_csrf(): void
    {
        // Unauthenticated -> 401 JSON (bukan 419 CSRF dan bukan redirect 302)
        $unauth = $this->postJson('/broadcasting/auth', [
            'socket_id' => '12345.67890',
            'channel_name' => "private-store.{$this->storeA->id}",
        ]);
        $unauth->assertStatus(401);

        // Sanctum Bearer token untuk user Toko A mengakses private-store.{A} -> 200 OK + auth signature
        $tokenA = $this->cashierA->createToken('test')->plainTextToken;
        $allowed = $this->withHeaders([
            'Authorization' => "Bearer {$tokenA}",
            'Accept' => 'application/json',
        ])->post('/broadcasting/auth', [
            'socket_id' => '12345.67890',
            'channel_name' => "private-store.{$this->storeA->id}",
        ]);
        $allowed->assertOk();
        $allowed->assertJsonStructure(['auth']);
    }

    #[Test]
    public function broadcasting_auth_enforces_strict_multi_tenant_isolation(): void
    {
        // User Toko A TIDAK BOLEH mengakses channel Toko B
        $tokenA = $this->superadminA->createToken('test')->plainTextToken;
        $crossTenant = $this->withHeaders([
            'Authorization' => "Bearer {$tokenA}",
            'Accept' => 'application/json',
        ])->post('/broadcasting/auth', [
            'socket_id' => '12345.67890',
            'channel_name' => "private-store.{$this->storeB->id}",
        ]);
        $crossTenant->assertStatus(403);

        // User non-Developer dengan store_id null TIDAK BOLEH mengakses store.0 maupun store lain
        $this->app['auth']->forgetGuards();
        $orphanUser = User::factory()->create(['store_id' => null]);
        $orphanUser->assignRole('Kasir');
        $orphanToken = $orphanUser->createToken('test')->plainTextToken;
        $this->withHeaders([
            'Authorization' => "Bearer {$orphanToken}",
            'Accept' => 'application/json',
        ])->post('/broadcasting/auth', [
            'socket_id' => '12345.67890',
            'channel_name' => 'private-store.0',
        ])->assertStatus(403);

        // Developer BOLEH mengakses channel toko yang valid, tapi ditolak jika toko tidak ada
        $this->app['auth']->forgetGuards();
        $devToken = $this->developer->createToken('test')->plainTextToken;
        $this->withHeaders([
            'Authorization' => "Bearer {$devToken}",
            'Accept' => 'application/json',
        ])->post('/broadcasting/auth', [
            'socket_id' => '12345.67890',
            'channel_name' => "private-store.{$this->storeB->id}",
        ])->assertOk()->assertJsonStructure(['auth']);

        $this->withHeaders([
            'Authorization' => "Bearer {$devToken}",
            'Accept' => 'application/json',
        ])->post('/broadcasting/auth', [
            'socket_id' => '12345.67890',
            'channel_name' => 'private-store.999999',
        ])->assertStatus(403);
    }

    #[Test]
    public function cors_headers_allow_etag_and_broadcasting_auth(): void
    {
        $preflightBroadcast = $this->call('OPTIONS', '/broadcasting/auth', [], [], [], [
            'HTTP_ORIGIN' => 'http://localhost:5173',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'Authorization, Content-Type, Accept',
        ]);
        $this->assertContains($preflightBroadcast->getStatusCode(), [200, 204]);
        $this->assertNotEmpty($preflightBroadcast->headers->get('Access-Control-Allow-Origin'));

        $token = $this->superadminA->createToken('test')->plainTextToken;
        $apiResponse = $this->withHeaders([
            'Origin' => 'http://localhost:5173',
            'Authorization' => "Bearer {$token}",
            'Accept' => 'application/json',
        ])->get('/api/v1/categories');

        $apiResponse->assertOk();
        $exposed = strtolower((string) $apiResponse->headers->get('Access-Control-Expose-Headers'));
        $this->assertStringContainsString('etag', $exposed);
    }

    #[Test]
    public function http_etag_returns_304_not_modified_and_invalidates_on_mutation(): void
    {
        Event::fake([StoreDataUpdated::class]);

        Category::create([
            'store_id' => $this->storeA->id,
            'name' => 'Makanan',
            'description' => 'Kategori makanan',
        ]);

        // Request pertama -> 200 OK + ETag + struktur JSON tidak berubah
        $first = $this->actingAs($this->superadminA, 'sanctum')->getJson('/api/v1/categories');
        $first->assertOk();
        $first->assertJsonCount(1, 'data');
        $etag = $first->headers->get('ETag');
        $this->assertNotEmpty($etag);
        $this->assertStringContainsString('Authorization', (string) $first->headers->get('Vary'));

        // Request kedua dengan If-None-Match sama -> 304 Not Modified (body kosong)
        $second = $this->actingAs($this->superadminA, 'sanctum')
            ->withHeaders(['If-None-Match' => $etag])
            ->getJson('/api/v1/categories');
        $second->assertStatus(304);
        $this->assertSame('', $second->getContent());
        $this->assertSame($etag, $second->headers->get('ETag'));

        // Request dengan weak ETag (W/"...") -> juga 304 Not Modified
        $weak = $this->actingAs($this->superadminA, 'sanctum')
            ->withHeaders(['If-None-Match' => 'W/' . $etag])
            ->getJson('/api/v1/categories');
        $weak->assertStatus(304);

        // Mutasi kategori baru -> broadcast category.updated + ETag berubah pada GET berikutnya
        $create = $this->actingAs($this->superadminA, 'sanctum')->postJson('/api/v1/categories', [
            'name' => 'Minuman',
            'description' => 'Kategori minuman',
        ]);
        $create->assertCreated();

        Event::assertDispatched(StoreDataUpdated::class, function (StoreDataUpdated $event) {
            return $event->storeId === $this->storeA->id
                && $event->broadcastAs() === StoreBroadcaster::EVENT_CATEGORY_UPDATED
                && $event->resource === 'categories'
                && $event->action === 'created';
        });

        $afterMutation = $this->actingAs($this->superadminA, 'sanctum')
            ->withHeaders(['If-None-Match' => $etag])
            ->getJson('/api/v1/categories');
        $afterMutation->assertOk();
        $afterMutation->assertJsonCount(2, 'data');
        $this->assertNotSame($etag, $afterMutation->headers->get('ETag'));
    }

    #[Test]
    public function mutations_dispatch_expected_events_and_optimized_endpoints_work(): void
    {
        Event::fake([StoreDataUpdated::class]);

        // Seed akun dasar akuntansi untuk Toko A
        $accounts = [
            ['code' => '1101', 'name' => 'Kas Tunai', 'type' => 'Aset'],
            ['code' => '1102', 'name' => 'Bank / QRIS', 'type' => 'Aset'],
            ['code' => '1103', 'name' => 'Persediaan', 'type' => 'Aset'],
            ['code' => '2102', 'name' => 'PPN Keluaran', 'type' => 'Liabilitas'],
            ['code' => '3101', 'name' => 'Modal', 'type' => 'Ekuitas'],
            ['code' => '3102', 'name' => 'Laba Ditahan', 'type' => 'Ekuitas'],
            ['code' => '4101', 'name' => 'Pendapatan Penjualan', 'type' => 'Pendapatan'],
            ['code' => '4102', 'name' => 'Pendapatan Lainnya', 'type' => 'Pendapatan'],
            ['code' => '5101', 'name' => 'HPP', 'type' => 'Biaya'],
            ['code' => '5102', 'name' => 'Biaya Operasional', 'type' => 'Biaya'],
            ['code' => '5103', 'name' => 'Diskon Penjualan', 'type' => 'Biaya'],
        ];
        foreach ($accounts as $acc) {
            Account::create(array_merge($acc, ['store_id' => $this->storeA->id, 'is_system' => true]));
        }

        $category = Category::create(['store_id' => $this->storeA->id, 'name' => 'Kopi']);
        $pm = PaymentMethod::create([
            'store_id' => $this->storeA->id,
            'name' => 'Tunai',
            'type' => 'cash',
            'is_active' => true,
        ]);

        // 1. Create product -> product.updated
        $prodRes = $this->actingAs($this->superadminA, 'sanctum')->postJson('/api/v1/products', [
            'name' => 'Espresso',
            'price' => 25000,
            'cost' => 10000,
            'category_id' => $category->id,
        ]);
        $prodRes->assertCreated();
        $productId = $prodRes->json('data.id');
        Product::whereKey($productId)->update(['stock' => 20]);

        Event::assertDispatched(StoreDataUpdated::class, fn (StoreDataUpdated $e) => $e->broadcastAs() === 'product.updated');

        // Seed modal awal Kas 1101 agar buka sesi 100.000 memenuhi validasi ketat anti-minus
        $kas1101 = \App\Models\Account::withoutGlobalScopes()->where('store_id', $this->storeA->id)->where('code', '1101')->firstOrFail();
        $eq3101 = \App\Models\Account::withoutGlobalScopes()->where('store_id', $this->storeA->id)->where('code', '3101')->firstOrFail();
        \App\Models\JournalEntry::withoutGlobalScopes()->create(['store_id' => $this->storeA->id, 'account_id' => $kas1101->id, 'journalable_type' => \App\Models\Account::class, 'journalable_id' => $kas1101->id, 'date' => now()->toDateString(), 'debit' => 100000, 'credit' => 0, 'description' => 'Seed modal laci']);
        \App\Models\JournalEntry::withoutGlobalScopes()->create(['store_id' => $this->storeA->id, 'account_id' => $eq3101->id, 'journalable_type' => \App\Models\Account::class, 'journalable_id' => $eq3101->id, 'date' => now()->toDateString(), 'debit' => 0, 'credit' => 100000, 'description' => 'Seed modal laci']);

        // 2. Open cashier session -> session.updated
        $openRes = $this->actingAs($this->cashierA, 'sanctum')->postJson('/api/v1/cashier-sessions/open', [
            'opening_balance' => 100000,
        ]);
        $openRes->assertCreated();
        Event::assertDispatched(StoreDataUpdated::class, fn (StoreDataUpdated $e) => $e->broadcastAs() === 'session.updated');

        // 3. Create paid sale -> sale.created + stock.updated + finance.updated
        $saleRes = $this->actingAs($this->cashierA, 'sanctum')->postJson('/api/v1/sales', [
            'payment_method_id' => $pm->id,
            'details' => [
                ['product_id' => $productId, 'quantity' => 2],
            ],
        ]);
        $saleRes->assertCreated();
        $saleId = $saleRes->json('data.id');

        Event::assertDispatched(StoreDataUpdated::class, fn (StoreDataUpdated $e) => $e->broadcastAs() === 'sale.created');
        Event::assertDispatched(StoreDataUpdated::class, fn (StoreDataUpdated $e) => $e->broadcastAs() === 'stock.updated');
        Event::assertDispatched(StoreDataUpdated::class, fn (StoreDataUpdated $e) => $e->broadcastAs() === 'finance.updated');

        // 4. Verify optimized read endpoints return expected payloads without N+1 regressions
        DB::enableQueryLog();
        $accountsRes = $this->actingAs($this->superadminA, 'sanctum')->getJson('/api/v1/accounts');
        $accountQueryCount = count(DB::getQueryLog());
        DB::flushQueryLog();
        $accountsRes->assertOk();
        // 11 akun harus diselesaikan dalam <= 5 query (sebelumnya 26+ query!)
        $this->assertLessThanOrEqual(5, $accountQueryCount);

        $salesListRes = $this->actingAs($this->superadminA, 'sanctum')->getJson('/api/v1/sales');
        $salesListRes->assertOk();
        $salesListRes->assertJsonPath('data.0.id', $saleId);
        $salesListRes->assertJsonPath('data.0.details.0.returned_quantity', 0);

        $sessionsRes = $this->actingAs($this->superadminA, 'sanctum')->getJson('/api/v1/cashier-sessions');
        $sessionsRes->assertOk();
        $sessionsRes->assertJsonPath('data.0.total_sales', 50000);

        $today = now()->toDateString();
        $pnlRes = $this->actingAs($this->superadminA, 'sanctum')->getJson("/api/v1/reports/profit-loss?start_date={$today}&end_date={$today}");
        $pnlRes->assertOk();
        $pnlRes->assertJsonStructure(['total_revenue', 'total_expense', 'cogs', 'gross_profit', 'net_profit', 'revenue_details', 'expense_details']);

        $dashRes = $this->actingAs($this->superadminA, 'sanctum')->getJson('/api/v1/dashboard');
        $dashRes->assertOk();
        $dashRes->assertJsonPath('transaction_today', 1);
    }
}
