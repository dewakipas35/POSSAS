<?php

namespace Tests\Feature;

use App\Console\Commands\ShiftDatetimesToAppTimezone;
use App\Models\Account;
use App\Models\Setting;
use App\Models\Store;
use App\Models\Voucher;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class AuditRound4R1TimezoneCutoverTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function confirm_without_before_and_without_maintenance_or_allow_live_are_rejected(): void
    {
        // 1. --confirm tanpa --before WAJIB ditolak (sertakan contoh perintah)
        $exitNoBefore = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--allow-live' => true,
        ]);
        $this->assertNotEquals(0, $exitNoBefore);
        $this->assertStringContainsString('--before=', Artisan::output());

        // 2. --confirm dengan --before invalid format WAJIB ditolak
        $exitBadBefore = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--before' => '2026-01-11',
            '--allow-live' => true,
        ]);
        $this->assertNotEquals(0, $exitBadBefore);

        // 3. --confirm tanpa maintenance mode dan tanpa --allow-live WAJIB ditolak
        $exitLive = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--before' => '2026-01-11 00:00:00',
        ]);
        $this->assertNotEquals(0, $exitLive);
        $this->assertStringContainsString('--allow-live', Artisan::output());
    }

    #[Test]
    public function cutover_exclusions_manual_date_preservation_dry_run_marker_and_second_run_lock(): void
    {
        $store = Store::first() ?? Store::create([
            'name' => 'Toko R1',
            'slug' => 'toko-r1',
            'code' => 'TOKR1',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($store);

        $account = Account::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('code', '1101')
            ->firstOrFail();

        $cutover = '2026-01-11 00:00:00';

        // Baris 1: Sebelum cutover, DATE otomatis (sama dengan UTC created_at 2026-01-10) -> harus tergeser ke 2026-01-11 01:30:00 & date = 2026-01-11
        $autoBeforeId = DB::table('journal_entries')->insertGetId([
            'store_id' => $store->id,
            'account_id' => $account->id,
            'date' => '2026-01-10',
            'debit' => 10000,
            'credit' => 0,
            'description' => 'Jurnal otomatis sebelum cutover',
            'journalable_type' => Store::class,
            'journalable_id' => $store->id,
            'created_at' => '2026-01-10 18:30:00',
            'updated_at' => '2026-01-10 18:35:00',
        ]);

        // Baris 2: Sebelum cutover, DATE diisi manual/backdated (mis. pembayaran pajak 2026-01-05) -> created_at tergeser, tetapi date HARUS tetap 2026-01-05
        $manualBeforeId = DB::table('journal_entries')->insertGetId([
            'store_id' => $store->id,
            'account_id' => $account->id,
            'date' => '2026-01-05',
            'debit' => 25000,
            'credit' => 0,
            'description' => 'Setoran pajak backdated',
            'journalable_type' => Store::class,
            'journalable_id' => $store->id,
            'created_at' => '2026-01-10 19:00:00',
            'updated_at' => '2026-01-10 19:00:00',
        ]);

        // Baris 3: Sesudah cutover (sudah WIB) -> TIDAK BOLEH tergeser
        $afterCutoverId = DB::table('journal_entries')->insertGetId([
            'store_id' => $store->id,
            'account_id' => $account->id,
            'date' => '2026-01-11',
            'debit' => 30000,
            'credit' => 0,
            'description' => 'Jurnal baru sesudah cutover',
            'journalable_type' => Store::class,
            'journalable_id' => $store->id,
            'created_at' => '2026-01-11 08:00:00',
            'updated_at' => '2026-01-11 08:05:00',
        ]);

        // Baris 4: Voucher sebelum cutover -> valid_from & valid_to TIDAK BOLEH digeser (jam lokal user), created_at tetap digeser
        $voucherId = DB::table('vouchers')->insertGetId([
            'store_id' => $store->id,
            'code' => 'PROMOR1',
            'type' => 'percent',
            'value' => 10,
            'is_active' => 1,
            'valid_from' => '2026-01-10 08:00:00',
            'valid_to' => '2026-01-10 23:59:00',
            'created_at' => '2026-01-10 10:00:00',
            'updated_at' => '2026-01-10 10:00:00',
        ]);

        // 1. Dry-run tidak menulis perubahan dan melaporkan jumlah dihitung ulang vs dilewati
        $dryExit = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--dry-run' => true,
            '--before' => $cutover,
        ]);
        $this->assertEquals(0, $dryExit);
        $dryOutput = Artisan::output();
        $this->assertStringContainsString('journal_entries', $dryOutput);
        $this->assertStringContainsString('recomputed', strtolower($dryOutput));
        $this->assertStringContainsString('skipped', strtolower($dryOutput));

        // Pastikan dry-run tidak mengubah data
        $this->assertSame('2026-01-10 18:30:00', (string) DB::table('journal_entries')->where('id', $autoBeforeId)->value('created_at'));

        // 2. Jalankan --confirm dengan --before dan --allow-live
        $applyExit = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--before' => $cutover,
            '--allow-live' => true,
        ]);
        $this->assertEquals(0, $applyExit);

        // Baris 1 (auto sebelum cutover): +7 jam & date berubah 2026-01-11
        $row1 = DB::table('journal_entries')->where('id', $autoBeforeId)->first();
        $this->assertSame('2026-01-11 01:30:00', (string) $row1->created_at);
        $this->assertSame('2026-01-11 01:35:00', (string) $row1->updated_at);
        $this->assertSame('2026-01-11', substr((string) $row1->date, 0, 10));

        // Baris 2 (manual sebelum cutover): created_at +7 jam, tetapi date manual TETAP 2026-01-05
        $row2 = DB::table('journal_entries')->where('id', $manualBeforeId)->first();
        $this->assertSame('2026-01-11 02:00:00', (string) $row2->created_at);
        $this->assertSame('2026-01-05', substr((string) $row2->date, 0, 10));

        // Baris 3 (sesudah cutover): TIDAK berubah sama sekali
        $row3 = DB::table('journal_entries')->where('id', $afterCutoverId)->first();
        $this->assertSame('2026-01-11 08:00:00', (string) $row3->created_at);
        $this->assertSame('2026-01-11 08:05:00', (string) $row3->updated_at);
        $this->assertSame('2026-01-11', substr((string) $row3->date, 0, 10));

        // Baris 4 (voucher): valid_from & valid_to TIDAK berubah; created_at sebelum cutover tergeser +7 jam
        $voucher = DB::table('vouchers')->where('id', $voucherId)->first();
        $this->assertSame('2026-01-10 08:00:00', (string) $voucher->valid_from);
        $this->assertSame('2026-01-10 23:59:00', (string) $voucher->valid_to);
        $this->assertSame('2026-01-10 17:00:00', (string) $voucher->created_at);

        // Marker wajib menyimpan nilai --before
        $marker = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->where('key', ShiftDatetimesToAppTimezone::MARKER_KEY)
            ->first();
        $this->assertNotNull($marker);
        $this->assertStringContainsString("before={$cutover}", (string) $marker->value);

        // Run kedua WAJIB ditolak dan tidak menggeser lagi
        $secondExit = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--before' => $cutover,
            '--allow-live' => true,
        ]);
        $this->assertNotEquals(0, $secondExit);
        $this->assertSame('2026-01-11 01:30:00', (string) DB::table('journal_entries')->where('id', $autoBeforeId)->value('created_at'));
    }
}
