<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\JournalEntry;
use App\Models\PaymentMethod;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleDetail;
use App\Models\SaleReturn;
use App\Models\Store;
use App\Models\User;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AuditRound9R17ToR19Test extends TestCase
{
    use RefreshDatabase;

    private function seedStoreFixture(string $slug): array
    {
        $store = Store::create([
            'name' => 'Toko ' . strtoupper($slug),
            'slug' => $slug,
            'code' => strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $slug), 0, 8)),
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($store);

        $role = Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);
        $superadmin = User::factory()->create([
            'store_id' => $store->id,
            'email' => $slug . '@example.com',
        ]);
        $superadmin->assignRole($role);

        $category = Category::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'name' => 'Minuman ' . $slug,
        ]);
        $product = Product::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'category_id' => $category->id,
            'name' => 'Kopi ' . $slug,
            'price' => 50000,
            'cost' => 20000,
            'stock' => 20,
        ]);
        $qrisMethod = PaymentMethod::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('is_gateway', true)
            ->firstOrFail();

        return [$store, $superadmin, $product, $qrisMethod];
    }

    public function test_r18_reconciliation_metadata_skips_queries_when_no_needs_reconciliation_and_batches_two_queries_when_present(): void
    {
        [$store, $superadmin, $product, $qrisMethod] = $this->seedStoreFixture('r18-meta-queries');

        $paidSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'paid',
            'midtrans_order_id' => 'POS-R18-PAID-1',
            'gateway_refunded_amount' => 0,
            'gateway_refund_journaled_amount' => 0,
        ]);
        SaleDetail::create([
            'sale_id' => $paidSale->id,
            'product_id' => $product->id,
            'quantity' => 1,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 50000,
        ]);

        Sanctum::actingAs($superadmin);

        // (a) Daftar penjualan TANPA needs_reconciliation -> 0 query metadata ke journal_entries/sale_returns
        $directQueries = [];
        DB::listen(function ($query) use (&$directQueries) {
            $directQueries[] = $query->sql;
        });
        Sale::attachReconciliationMetadata([$paidSale]);
        $this->assertCount(0, $directQueries, 'attachReconciliationMetadata tidak boleh menjalankan query apa pun jika tidak ada sale needs_reconciliation.');

        $reportQueries = [];
        $listeningReport = true;
        DB::listen(function ($query) use (&$reportQueries, &$listeningReport) {
            if ($listeningReport) {
                $reportQueries[] = strtolower($query->sql);
            }
        });

        $reportRes = $this->getJson('/api/v1/reports/sales?per_page=20');
        $listeningReport = false;
        $reportRes->assertOk();

        $journalMetadataQueries = array_filter($reportQueries, fn ($sql) => str_contains($sql, 'journal_entries'));
        $returnMetadataQueries = array_filter($reportQueries, fn ($sql) => str_contains($sql, 'sale_returns') && str_contains($sql, 'group by'));
        $this->assertCount(0, $journalMetadataQueries, 'GET /reports/sales tanpa needs_reconciliation tidak boleh query journal_entries.');
        $this->assertCount(0, $returnMetadataQueries, 'GET /reports/sales tanpa needs_reconciliation tidak boleh query batch sale_returns untuk metadata.');

        // (c) Sale non-rekonsiliasi memiliki field null
        $paidReportRow = collect($reportRes->json('data'))->firstWhere('id', $paidSale->id);
        $this->assertNotNull($paidReportRow);
        $this->assertArrayHasKey('origin', $paidReportRow);
        $this->assertNull($paidReportRow['origin']);
        $this->assertNull($paidReportRow['unbooked_gateway_refund']);
        $this->assertNull($paidReportRow['remaining_reversible']);

        $showPaidQueries = [];
        $listeningShow = true;
        DB::listen(function ($query) use (&$showPaidQueries, &$listeningShow) {
            if ($listeningShow) {
                $showPaidQueries[] = strtolower($query->sql);
            }
        });
        $showPaid = $this->getJson('/api/v1/sales/' . $paidSale->id);
        $listeningShow = false;
        $showPaid->assertOk()
            ->assertJsonPath('data.origin', null)
            ->assertJsonPath('data.unbooked_gateway_refund', null)
            ->assertJsonPath('data.remaining_reversible', null);
        $this->assertCount(0, array_filter($showPaidQueries, fn ($sql) => str_contains($sql, 'journal_entries')));

        // (b) Tambahkan 1 BOOKED dan 1 UNBOOKED needs_reconciliation -> tepat 2 query batch, field terisi benar, paid tetap null
        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1102')->firstOrFail();
        $revAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '4101')->firstOrFail();

        $bookedSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'needs_reconciliation',
            'midtrans_order_id' => 'POS-R18-BOOKED-2',
            'gateway_refunded_amount' => 60000,
            'gateway_refund_journaled_amount' => 30000,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $bankAccount->id,
            'date' => now()->toDateString(),
            'description' => 'Penjualan QRIS #' . $bookedSale->id,
            'debit' => 100000,
            'credit' => 0,
            'journalable_type' => Sale::class,
            'journalable_id' => $bookedSale->id,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $revAccount->id,
            'date' => now()->toDateString(),
            'description' => 'Penjualan QRIS #' . $bookedSale->id,
            'debit' => 0,
            'credit' => 100000,
            'journalable_type' => Sale::class,
            'journalable_id' => $bookedSale->id,
        ]);
        SaleReturn::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'sale_id' => $bookedSale->id,
            'user_id' => $superadmin->id,
            'total_refund_amount' => 50000,
        ]);

        $unbookedSale = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 50000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 50000,
            'payment_status' => 'needs_reconciliation',
            'midtrans_order_id' => 'POS-R18-UNBOOKED-3',
            'gateway_refunded_amount' => 0,
            'gateway_refund_journaled_amount' => 0,
        ]);

        $batchQueries = [];
        $listeningBatch = true;
        DB::listen(function ($query) use (&$batchQueries, &$listeningBatch) {
            if ($listeningBatch) {
                $batchQueries[] = strtolower($query->sql);
            }
        });

        Sale::attachReconciliationMetadata([$paidSale, $bookedSale, $unbookedSale]);
        $listeningBatch = false;

        $this->assertCount(2, $batchQueries, 'Harus tepat 2 query batch (journal_entries & sale_returns) saat ada sale needs_reconciliation.');
        $this->assertNull($paidSale->origin);
        $this->assertNull($paidSale->unbooked_gateway_refund);
        $this->assertNull($paidSale->remaining_reversible);

        $this->assertSame('booked', $bookedSale->origin);
        $this->assertEquals(30000.0, $bookedSale->unbooked_gateway_refund);
        $this->assertEquals(20000.0, $bookedSale->remaining_reversible);

        $this->assertSame('unbooked', $unbookedSale->origin);
        $this->assertEquals(0.0, $unbookedSale->unbooked_gateway_refund);
        $this->assertEquals(50000.0, $unbookedSale->remaining_reversible);

        // Respons resolve-reconciliation tetap menyertakan metadata sale yang baru diselesaikan
        $resolveRes = $this->postJson('/api/v1/sales/' . $unbookedSale->id . '/resolve-reconciliation', [
            'action' => 'mark_refunded',
            'note' => 'Sudah dikembalikan manual lewat dashboard Midtrans',
        ]);
        $resolveRes->assertOk()
            ->assertJsonPath('data.payment_status', 'refunded')
            ->assertJsonPath('data.origin', 'unbooked')
            ->assertJsonPath('data.unbooked_gateway_refund', 0)
            ->assertJsonPath('data.remaining_reversible', 50000);
    }

    public function test_r19_attach_reconciliation_metadata_does_not_dirty_model_and_save_succeeds(): void
    {
        [$store, $superadmin, $product, $qrisMethod] = $this->seedStoreFixture('r19-non-attr');

        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '1102')->firstOrFail();
        $revAccount = Account::withoutGlobalScopes()->where('store_id', $store->id)->where('code', '4101')->firstOrFail();

        $sale = Sale::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'user_id' => $superadmin->id,
            'payment_method_id' => $qrisMethod->id,
            'total_amount' => 100000,
            'discount_amount' => 0,
            'tax_amount' => 0,
            'final_amount' => 100000,
            'payment_status' => 'needs_reconciliation',
            'midtrans_order_id' => 'POS-R19-BOOKED-1',
            'gateway_refunded_amount' => 40000,
            'gateway_refund_journaled_amount' => 10000,
        ]);
        SaleDetail::create([
            'sale_id' => $sale->id,
            'product_id' => $product->id,
            'quantity' => 2,
            'price_per_unit' => 50000,
            'cost_per_unit' => 20000,
            'subtotal' => 100000,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $bankAccount->id,
            'date' => now()->toDateString(),
            'description' => 'Penjualan QRIS #' . $sale->id,
            'debit' => 100000,
            'credit' => 0,
            'journalable_type' => Sale::class,
            'journalable_id' => $sale->id,
        ]);
        JournalEntry::withoutGlobalScopes()->create([
            'store_id' => $store->id,
            'account_id' => $revAccount->id,
            'date' => now()->toDateString(),
            'description' => 'Penjualan QRIS #' . $sale->id,
            'debit' => 0,
            'credit' => 100000,
            'journalable_type' => Sale::class,
            'journalable_id' => $sale->id,
        ]);

        $freshSale = Sale::withoutGlobalScopes()->findOrFail($sale->id);
        Sale::attachReconciliationMetadata([$freshSale]);

        // Metadata tidak boleh mengotori atribut Eloquent -> getDirty() kosong dan save() aman tanpa error SQL
        $this->assertSame([], $freshSale->getDirty(), 'attachReconciliationMetadata tidak boleh menulis atribut Eloquent yang membuat model dirty.');
        $this->assertTrue($freshSale->save());

        // Kontrak JSON /sales/{id} dan /reports/sales tetap memuat ketiga field untuk sale needs_reconciliation
        Sanctum::actingAs($superadmin);

        $this->getJson('/api/v1/sales/' . $sale->id)
            ->assertOk()
            ->assertJsonPath('data.origin', 'booked')
            ->assertJsonPath('data.unbooked_gateway_refund', 30000)
            ->assertJsonPath('data.remaining_reversible', 90000);

        $reportRow = collect($this->getJson('/api/v1/reports/sales?per_page=20')->assertOk()->json('data'))
            ->firstWhere('id', $sale->id);
        $this->assertSame('booked', $reportRow['origin'] ?? null);
        $this->assertEquals(30000.0, (float) ($reportRow['unbooked_gateway_refund'] ?? -1));
        $this->assertEquals(90000.0, (float) ($reportRow['remaining_reversible'] ?? -1));
    }
}
