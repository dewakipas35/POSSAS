<?php

namespace Tests\Concurrency;

use App\Console\Commands\ShiftDatetimesToAppTimezone;
use App\Models\Account;
use App\Models\Store;
use App\Services\StoreInitializerService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

#[Group('mysql-concurrency')]
#[Group('mysql')]
class ShiftDatetimesMySqlTest extends TestCase
{
    private const PROBE_TABLE = 'tz_shift_mysql_probe';

    private static bool $migrated = false;

    protected function setUp(): void
    {
        parent::setUp();

        $connection = (string) config('database.default');
        $database = (string) config("database.connections.{$connection}.database", '');

        if (!in_array($connection, ['mysql', 'mariadb'], true) || $database === '' || !str_ends_with($database, '_test')) {
            $this->markTestSkipped(
                "MySQL timezone shift suite dilewati demi keamanan: wajib DB_CONNECTION=mysql|mariadb dan DB_DATABASE berakhiran '_test' " .
                "(terdeteksi: connection='{$connection}', database='{$database}')."
            );
        }

        if (!self::$migrated) {
            Artisan::call('migrate:fresh', ['--force' => true]);
            self::$migrated = true;
        }

        DB::table('settings')
            ->whereNull('store_id')
            ->where('key', ShiftDatetimesToAppTimezone::MARKER_KEY)
            ->delete();

        Schema::dropIfExists(self::PROBE_TABLE);
        Schema::create(self::PROBE_TABLE, function (Blueprint $table) {
            $table->id();
            $table->timestamp('ts_col')->nullable();
            $table->dateTime('dt_col')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->timestamp('updated_at')->nullable();
        });
    }

    protected function tearDown(): void
    {
        try {
            $connection = (string) config('database.default');
            $database = (string) config("database.connections.{$connection}.database", '');
            if (in_array($connection, ['mysql', 'mariadb'], true) && str_ends_with($database, '_test')) {
                Schema::dropIfExists(self::PROBE_TABLE);
                DB::table('settings')
                    ->whereNull('store_id')
                    ->where('key', ShiftDatetimesToAppTimezone::MARKER_KEY)
                    ->delete();
                DB::statement("SET SESSION time_zone = '+00:00'");
            }
        } catch (\Throwable) {
            // Ignore cleanup errors when skipped
        }

        parent::tearDown();
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function assertProbeColumnTypes(): array
    {
        $database = (string) config('database.connections.' . config('database.default') . '.database');
        $cols = DB::select(
            "SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME IN ('ts_col', 'dt_col')",
            [$database, self::PROBE_TABLE]
        );
        $map = [];
        foreach ($cols as $col) {
            $map[$col->COLUMN_NAME] = strtolower((string) $col->DATA_TYPE);
        }

        $this->assertSame('timestamp', $map['ts_col'] ?? null, 'ts_col harus benar-benar bertipe MySQL TIMESTAMP');
        $this->assertSame('datetime', $map['dt_col'] ?? null, 'dt_col harus benar-benar bertipe MySQL DATETIME');

        return [$map['ts_col'], $map['dt_col']];
    }

    private function assertExactShiftForSessionTimezone(string $sessionTimeZone, string $expectedTimeDiff): void
    {
        config(['app.timezone' => 'Asia/Jakarta']);
        DB::statement("SET SESSION time_zone = '{$sessionTimeZone}'");

        $tzDiff = trim((string) (DB::selectOne("SELECT TIMEDIFF(NOW(), UTC_TIMESTAMP()) AS tz_diff")->tz_diff ?? ''));
        $this->assertSame($expectedTimeDiff, $tzDiff);

        $this->assertProbeColumnTypes();

        $beforeCutover = '2026-01-10 18:30:00';
        $afterCutover = '2026-01-11 08:00:00';
        $cutover = '2026-01-11 00:00:00';

        // Sisipkan baris sebelum & sesudah cutover dengan kolom TIMESTAMP dan DATETIME
        $beforeId = DB::table(self::PROBE_TABLE)->insertGetId([
            'ts_col' => $beforeCutover,
            'dt_col' => $beforeCutover,
            'created_at' => $beforeCutover,
            'updated_at' => '2026-01-10 18:35:00',
        ]);
        $afterId = DB::table(self::PROBE_TABLE)->insertGetId([
            'ts_col' => $afterCutover,
            'dt_col' => $afterCutover,
            'created_at' => $afterCutover,
            'updated_at' => '2026-01-11 08:05:00',
        ]);

        // Juga uji tabel domain nyata journal_entries (created_at TIMESTAMP + date DATE)
        $store = Store::withoutGlobalScopes()->first() ?? Store::create([
            'name' => 'Toko MySQL TZ',
            'slug' => 'toko-mysql-tz',
            'code' => 'TMYTZ',
            'status' => 'active',
        ]);
        app(StoreInitializerService::class)->initializeStore($store);
        $cashAccount = Account::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('code', '1101')
            ->firstOrFail();

        $autoJournalId = DB::table('journal_entries')->insertGetId([
            'store_id' => $store->id,
            'account_id' => $cashAccount->id,
            'date' => '2026-01-10',
            'is_manual_date' => false,
            'debit' => 50000,
            'credit' => 0,
            'description' => "MySQL TZ auto ({$sessionTimeZone})",
            'journalable_type' => Account::class,
            'journalable_id' => $cashAccount->id,
            'created_at' => $beforeCutover,
            'updated_at' => $beforeCutover,
        ]);

        $epochBefore = (int) DB::selectOne(
            'SELECT UNIX_TIMESTAMP(ts_col) AS ts_epoch FROM ' . self::PROBE_TABLE . ' WHERE id = ?',
            [$beforeId]
        )->ts_epoch;

        $exitCode = Artisan::call('app:shift-datetimes-to-app-timezone', [
            '--confirm' => true,
            '--before' => $cutover,
            '--allow-live' => true,
        ]);
        $output = Artisan::output();

        $this->assertSame(0, $exitCode, "Command gagal pada session time_zone='{$sessionTimeZone}'. Output:\n{$output}");

        $rowBefore = DB::selectOne(
            'SELECT ts_col, dt_col, created_at, updated_at, UNIX_TIMESTAMP(ts_col) AS ts_epoch, ' .
            'TIMESTAMPDIFF(MINUTE, ?, ts_col) AS ts_diff_min, ' .
            'TIMESTAMPDIFF(MINUTE, ?, dt_col) AS dt_diff_min ' .
            'FROM ' . self::PROBE_TABLE . ' WHERE id = ?',
            [$beforeCutover, $beforeCutover, $beforeId]
        );

        // Kedua kolom TIMESTAMP & DATETIME WAJIB bergeser TEPAT +420 menit (+7 jam), BUKAN +840 menit (+14 jam)!
        $this->assertSame('2026-01-11 01:30:00', (string) $rowBefore->ts_col);
        $this->assertSame('2026-01-11 01:30:00', (string) $rowBefore->dt_col);
        $this->assertSame('2026-01-11 01:30:00', (string) $rowBefore->created_at);
        $this->assertSame('2026-01-11 01:35:00', (string) $rowBefore->updated_at);
        $this->assertSame(420, (int) $rowBefore->ts_diff_min);
        $this->assertSame(420, (int) $rowBefore->dt_diff_min);
        $this->assertSame(25200, (int) $rowBefore->ts_epoch - $epochBefore, 'Epoch TIMESTAMP harus bertambah tepat +25200 detik (+420 menit)');

        // Baris sesudah cutover TIDAK boleh bergeser
        $rowAfter = DB::table(self::PROBE_TABLE)->where('id', $afterId)->first();
        $this->assertSame($afterCutover, (string) $rowAfter->ts_col);
        $this->assertSame($afterCutover, (string) $rowAfter->dt_col);
        $this->assertSame($afterCutover, (string) $rowAfter->created_at);
        $this->assertSame('2026-01-11 08:05:00', (string) $rowAfter->updated_at);

        // Jurnal otomatis pada journal_entries juga bergeser tepat +420 menit dan date menjadi 2026-01-11
        $journalRow = DB::table('journal_entries')->where('id', $autoJournalId)->first();
        $this->assertSame('2026-01-11 01:30:00', (string) $journalRow->created_at);
        $this->assertSame('2026-01-11', substr((string) $journalRow->date, 0, 10));

        // Pastikan tidak ada lagi pesan palsu DB_TIMEZONE di output
        $this->assertStringNotContainsString('DB_TIMEZONE', $output);
    }

    #[Test]
    public function mysql_shifts_timestamp_and_datetime_by_exact_420_minutes_under_utc_session_timezone(): void
    {
        $this->assertExactShiftForSessionTimezone('+00:00', '00:00:00');
    }

    #[Test]
    public function mysql_shifts_timestamp_and_datetime_by_exact_420_minutes_under_wib_session_timezone(): void
    {
        $this->assertExactShiftForSessionTimezone('+07:00', '07:00:00');
    }
}
