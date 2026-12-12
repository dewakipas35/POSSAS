<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Store;
use App\Services\StoreInitializerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class AuditRound3T7TimezoneShiftTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function shift_datetimes_command_respects_dry_run_shifts_by_7_hours_recomputes_date_and_blocks_second_run(): void
    {
        $store = Store::first() ?? Store::create([
            'name' => 'Toko T7',
            'slug' => 'toko-t7',
            'code' => 'TOKO7',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($store);

        $account = Account::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('code', '1101')
            ->firstOrFail();

        // Data lama dalam UTC: 2026-01-10 18:30:00 -> +7 jam = 2026-01-11 01:30:00 (pindah hari!)
        $entryId = DB::table('journal_entries')->insertGetId([
            'store_id' => $store->id,
            'account_id' => $account->id,
            'date' => '2026-01-10',
            'debit' => 50000,
            'credit' => 0,
            'description' => 'Data UTC lama',
            'journalable_type' => Store::class,
            'journalable_id' => $store->id,
            'created_at' => '2026-01-10 18:30:00',
            'updated_at' => '2026-01-10 18:30:00',
        ]);

        // 1. Dry-run tidak mengubah data apa pun
        $dryExit = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--dry-run' => true,
            '--before' => '2026-01-11 00:00:00',
        ]);
        $this->assertEquals(0, $dryExit);
        $afterDry = DB::table('journal_entries')->where('id', $entryId)->first();
        $this->assertSame('2026-01-10 18:30:00', (string) $afterDry->created_at);
        $this->assertSame('2026-01-10', substr((string) $afterDry->date, 0, 10));

        // 2. Tanpa --confirm & tanpa --dry-run ditolak
        $noConfirmExit = Artisan::call('app:shift-datetimes-to-app-timezone');
        $this->assertNotEquals(0, $noConfirmExit);

        // 3. Run pertama dengan --confirm + --before + --allow-live -> geser tepat +7 jam & hitung ulang date
        $firstExit = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--before' => '2026-01-11 00:00:00',
            '--allow-live' => true,
        ]);
        $this->assertEquals(0, $firstExit);

        $afterFirst = DB::table('journal_entries')->where('id', $entryId)->first();
        $this->assertSame('2026-01-11 01:30:00', (string) $afterFirst->created_at);
        $this->assertSame('2026-01-11', substr((string) $afterFirst->date, 0, 10));

        // 4. Run kedua ditolak karena marker sekali-jalan sudah tercatat; nilai tidak tergeser lagi
        $secondExit = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--before' => '2026-01-11 00:00:00',
            '--allow-live' => true,
        ]);
        $this->assertNotEquals(0, $secondExit);

        $afterSecond = DB::table('journal_entries')->where('id', $entryId)->first();
        $this->assertSame('2026-01-11 01:30:00', (string) $afterSecond->created_at);
    }
}
