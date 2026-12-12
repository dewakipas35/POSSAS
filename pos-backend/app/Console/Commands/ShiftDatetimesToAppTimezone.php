<?php

namespace App\Console\Commands;

use App\Models\Account;
use App\Models\Setting;
use Carbon\Carbon;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class ShiftDatetimesToAppTimezone extends Command
{
    public const MARKER_KEY = 'app_timezone_shifted_marker';

    /**
     * Kolom datetime yang DIKECUALIKAN dari pergeseran timezone (format: "tabel.kolom").
     *
     * Alasan:
     * - vouchers.valid_from & vouchers.valid_to diketik pengguna lewat input datetime-local
     *   sebagai jam lokal dan disimpan apa adanya tanpa konversi UTC, sehingga ketika
     *   APP_TIMEZONE berubah ke Asia/Jakarta nilainya sudah sesuai niat pengguna.
     *
     * @var array<int, string>
     */
    public const EXCLUDED_COLUMNS = [
        'vouchers.valid_from',
        'vouchers.valid_to',
    ];

    /**
     * Daftar putih eksplisit kolom bertipe DATE murni yang boleh dihitung ulang dari created_at.
     * Hanya baris yang tanggal lamanya == tanggal UTC dari created_at lama yang dihitung ulang;
     * baris yang tanggalnya diisi manual (mis. pembayaran pajak backdated) dibiarkan utuh.
     *
     * @var array<int, string>
     */
    public const PURE_DATE_WHITELIST = [
        'journal_entries.date',
    ];

    protected $signature = 'app:shift-datetimes-to-app-timezone
                            {--before= : Cutover UTC (format "Y-m-d H:i:s"). WAJIB untuk --confirm agar data baru pasca-WIB tidak bergeser dua kali}
                            {--dry-run : Simulasikan pergeseran waktu tanpa menulis perubahan ke database}
                            {--confirm : Konfirmasi eksekusi permanen setelah backup database dan maintenance mode}
                            {--allow-live : Izinkan eksekusi di luar maintenance mode (HANYA untuk pengujian/staging terkontrol)}
                            {--force-mysql-tz : Lewati proteksi session timezone MySQL (HANYA bila Anda yakin kolom TIMESTAMP tidak akan bergeser ganda)}';

    protected $description = 'Geser data kolom datetime/timestamp lama dari UTC ke APP_TIMEZONE secara aman dengan cutover --before, pengecualian kolom lokal, dan marker sekali-jalan.';

    /** @var array<int, string> */
    protected array $excludedTables = [
        'migrations',
        'jobs',
        'failed_jobs',
        'job_batches',
        'cache',
        'cache_locks',
        'sessions',
        'password_reset_tokens',
        'personal_access_tokens',
        'sqlite_sequence',
    ];

    public function handle(): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $confirm = (bool) $this->option('confirm');
        $allowLive = (bool) $this->option('allow-live');
        $forceMysqlTz = (bool) $this->option('force-mysql-tz');
        $beforeRaw = $this->option('before');
        $before = is_string($beforeRaw) ? trim($beforeRaw) : null;
        if ($before === '') {
            $before = null;
        }

        $targetTz = (string) config('app.timezone', 'Asia/Jakarta');
        $offsetMinutes = (int) Carbon::now($targetTz)->utcOffset();

        $this->warn('PERINGATAN: Sebelum menjalankan command ini di production, WAJIB backup database penuh dan aktifkan maintenance mode (`php artisan down`).');
        $this->line("Target timezone : {$targetTz} (offset: +{$offsetMinutes} menit / " . round($offsetMinutes / 60, 2) . ' jam)');

        if ($offsetMinutes === 0) {
            $this->error("APP_TIMEZONE ({$targetTz}) memiliki offset 0 terhadap UTC. Tidak ada pergeseran yang diperlukan.");
            return self::FAILURE;
        }

        // Validasi format --before (eksplisit dalam UTC) bila diisi
        if ($before !== null) {
            $parsedBefore = null;
            try {
                $parsedBefore = Carbon::createFromFormat('Y-m-d H:i:s', $before, 'UTC');
            } catch (\Throwable) {
                $parsedBefore = null;
            }
            if (!$parsedBefore || $parsedBefore->format('Y-m-d H:i:s') !== $before) {
                $this->error("Format --before tidak valid ('{$before}'). Gunakan format UTC persis \"Y-m-d H:i:s\", contoh:");
                $this->line('  php artisan app:shift-datetimes-to-app-timezone --before="2026-12-12 08:00:00" --confirm');
                return self::FAILURE;
            }
            $this->line("Cutover (--before UTC): {$before}");
        }

        // Cek marker sekali-jalan (fast-fail sebelum mengambil lock)
        $existingMarker = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->where('key', self::MARKER_KEY)
            ->first();

        if ($existingMarker) {
            $this->error("DITOLAK: Pergeseran timezone sudah pernah dijalankan sebelumnya (marker: {$existingMarker->value}). Command ini hanya boleh dijalankan satu kali.");
            return self::FAILURE;
        }

        if (!$dryRun && !$confirm) {
            $this->error('Eksekusi dibatalkan: gunakan --dry-run untuk simulasi atau tambahkan --confirm --before="Y-m-d H:i:s" setelah backup database & maintenance mode.');
            return self::FAILURE;
        }

        // --before WAJIB untuk --confirm agar data pasca-WIB tidak tergeser dua kali
        if ($confirm && !$dryRun && $before === null) {
            $this->error('DITOLAK: Opsi --before="Y-m-d H:i:s" (UTC) WAJIB diisi saat menggunakan --confirm.');
            $this->line('Contoh perintah:');
            $this->line('  php artisan down');
            $this->line('  php artisan app:shift-datetimes-to-app-timezone --before="2026-12-12 08:00:00" --confirm');
            return self::FAILURE;
        }

        // Tolak eksekusi tulis bila tidak dalam maintenance mode (kecuali --allow-live)
        if (!$dryRun && !app()->isDownForMaintenance() && !$allowLive) {
            $this->error('DITOLAK: Aplikasi tidak sedang dalam maintenance mode. Jalankan `php artisan down` terlebih dahulu (atau tambahkan --allow-live khusus staging/testing).');
            return self::FAILURE;
        }

        if ($dryRun && $before === null) {
            $this->warn('Dry-run dijalankan tanpa --before (mensimulasikan seluruh baris). Saat --confirm nanti, --before="Y-m-d H:i:s" wajib disertakan.');
        }

        $driver = DB::getDriverName();

        // Proteksi MySQL/MariaDB TIMESTAMP double-shift (+14 jam):
        // Kolom bertipe TIMESTAMP disimpan sebagai epoch UTC dan dikonversi otomatis oleh session time_zone MySQL.
        // Bila session MySQL tidak di +00:00 (mis. sudah +07:00), DATE_ADD(+7h) akan menggeser TIMESTAMP menjadi +14 jam!
        if (in_array($driver, ['mysql', 'mariadb'], true) && !$forceMysqlTz) {
            $tzDiffRow = DB::selectOne("SELECT TIMEDIFF(NOW(), UTC_TIMESTAMP()) AS tz_diff");
            $tzDiff = trim((string) ($tzDiffRow->tz_diff ?? '00:00:00'));
            if ($tzDiff !== '00:00:00' && $tzDiff !== '-00:00:00') {
                $msg = "MySQL/MariaDB session timezone bukan UTC (TIMEDIFF = {$tzDiff}). Menggeser kolom TIMESTAMP saat session non-UTC berisiko menyebabkan pergeseran ganda (+14 jam). Set DB_TIMEZONE='+00:00' saat menjalankan migrasi ini, atau gunakan --force-mysql-tz hanya bila Anda yakin.";
                if (!$dryRun) {
                    $this->error("DITOLAK: {$msg}");
                    return self::FAILURE;
                }
                $this->warn("PERINGATAN DRY-RUN: {$msg}");
            }
        }

        $tables = Schema::getTables();
        $summaryRows = [];
        $alreadyShiftedInsideTx = false;

        $work = function () use ($tables, $driver, $offsetMinutes, $dryRun, $before, $targetTz, &$summaryRows, &$alreadyShiftedInsideTx) {
            if (!$dryRun) {
                $lockedMarker = DB::table('settings')
                    ->whereNull('store_id')
                    ->where('key', self::MARKER_KEY)
                    ->lockForUpdate()
                    ->first();
                if ($lockedMarker) {
                    $alreadyShiftedInsideTx = true;
                    return;
                }
            }

            foreach ($tables as $tableInfo) {
                $tableName = is_array($tableInfo) ? ($tableInfo['name'] ?? '') : (string) $tableInfo;
                if ($tableName === '' || in_array($tableName, $this->excludedTables, true)) {
                    continue;
                }

                $columns = Schema::getColumns($tableName);
                /** @var array<string, bool> $datetimeCols column => isTimestamp */
                $datetimeCols = [];
                $pureDateCols = [];
                $hasCreatedAt = false;

                foreach ($columns as $col) {
                    $colName = $col['name'] ?? '';
                    $typeName = strtolower((string) ($col['type_name'] ?? ''));
                    $fullType = strtolower((string) ($col['type'] ?? ''));
                    $qualified = "{$tableName}.{$colName}";

                    if ($colName === 'created_at') {
                        $hasCreatedAt = true;
                    }

                    if (in_array($qualified, self::EXCLUDED_COLUMNS, true)) {
                        continue;
                    }

                    if (
                        in_array($typeName, ['datetime', 'timestamp'], true)
                        || str_contains($fullType, 'datetime')
                        || str_contains($fullType, 'timestamp')
                    ) {
                        $isTimestamp = ($typeName === 'timestamp' || str_contains($fullType, 'timestamp'));
                        $datetimeCols[$colName] = $isTimestamp;
                    } elseif (
                        ($typeName === 'date' || $fullType === 'date')
                        && in_array($qualified, self::PURE_DATE_WHITELIST, true)
                    ) {
                        $pureDateCols[] = $colName;
                    }
                }

                // 1. PENTING: Hitung ulang kolom DATE whitelist SEBELUM created_at digeser
                //    sehingga perbandingan `date == UTC DATE(created_at)` menggunakan created_at asli!
                if ($hasCreatedAt && !empty($pureDateCols)) {
                    foreach ($pureDateCols as $colName) {
                        [$recomputedCount, $skippedCount] = $this->countPureDateRows($tableName, $colName, $driver, $before);
                        if ($recomputedCount === 0 && $skippedCount === 0) {
                            continue;
                        }

                        if (!$dryRun && $recomputedCount > 0) {
                            $this->recomputePureDateColumn($tableName, $colName, $driver, $offsetMinutes, $before);
                        }

                        $summaryRows[] = [
                            $tableName,
                            $colName,
                            "date (recomputed={$recomputedCount}, skipped={$skippedCount})",
                            (string) $recomputedCount,
                        ];
                    }
                }

                // 2. Geser seluruh kolom datetime KECUALI created_at terlebih dahulu
                //    (updated_at pada tabel yang punya created_at difilter berdasarkan created_at asli < cutover)
                $hasCreatedAtInList = array_key_exists('created_at', $datetimeCols);
                foreach ($datetimeCols as $colName => $isTimestamp) {
                    if ($colName === 'created_at') {
                        continue;
                    }

                    $filterByCreatedAt = ($colName === 'updated_at' && $hasCreatedAt);
                    $count = $this->countEligibleDatetimeRows($tableName, $colName, $before, $filterByCreatedAt, $driver, $isTimestamp);
                    if ($count === 0) {
                        continue;
                    }

                    if (!$dryRun) {
                        $this->shiftDatetimeColumn($tableName, $colName, $driver, $offsetMinutes, $before, $filterByCreatedAt, $isTimestamp);
                    }

                    $summaryRows[] = [$tableName, $colName, "datetime (+{$offsetMinutes}m)", (string) $count];
                }

                // 3. Geser created_at paling akhir agar seluruh filter sebelumnya membaca created_at UTC asli
                if ($hasCreatedAtInList) {
                    $createdIsTimestamp = (bool) $datetimeCols['created_at'];
                    $count = $this->countEligibleDatetimeRows($tableName, 'created_at', $before, false, $driver, $createdIsTimestamp);
                    if ($count > 0) {
                        if (!$dryRun) {
                            $this->shiftDatetimeColumn($tableName, 'created_at', $driver, $offsetMinutes, $before, false, $createdIsTimestamp);
                        }

                        $summaryRows[] = [$tableName, 'created_at', "datetime (+{$offsetMinutes}m)", (string) $count];
                    }
                }
            }

            if (!$dryRun) {
                $markerValue = now()->toIso8601String() . "|tz={$targetTz}|offset={$offsetMinutes}m|before={$before}";
                DB::table('settings')->insert([
                    'store_id' => null,
                    'key' => self::MARKER_KEY,
                    'value' => $markerValue,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        };

        if ($dryRun) {
            $work();
        } else {
            $lock = Cache::lock('app_timezone_shift_lock', 600);
            if (!$lock->get()) {
                $this->error('DITOLAK: Proses pergeseran timezone lain sedang berjalan. Tunggu hingga selesai.');
                return self::FAILURE;
            }

            try {
                DB::transaction($work);
            } finally {
                $lock->release();
            }

            if ($alreadyShiftedInsideTx) {
                $this->error('DITOLAK: Pergeseran timezone sudah tercatat oleh proses lain.');
                return self::FAILURE;
            }
        }

        $mode = $dryRun ? '[DRY-RUN]' : '[APPLIED]';
        $this->info("{$mode} Ringkasan pergeseran kolom waktu:");
        if (empty($summaryRows)) {
            $this->line('  Tidak ada baris data yang perlu digeser.');
        } else {
            $this->table(['Tabel', 'Kolom', 'Aksi', 'Jumlah Baris'], $summaryRows);
        }

        return self::SUCCESS;
    }

    protected function countEligibleDatetimeRows(
        string $table,
        string $column,
        ?string $before,
        bool $filterByCreatedAt,
        string $driver = 'sqlite',
        bool $isTimestamp = false
    ): int {
        $query = DB::table($table)->whereNotNull($column);

        if ($before !== null) {
            $query->where($column, '<', $before);
            if ($filterByCreatedAt) {
                $query->where(function ($q) use ($before) {
                    $q->where('created_at', '<', $before)
                        ->orWhereNull('created_at');
                });
            }
        }

        if ($isTimestamp && in_array($driver, ['mysql', 'mariadb'], true)) {
            $query->where($column, '<', '2038-01-19 00:00:00');
        }

        return $query->count();
    }

    protected function shiftDatetimeColumn(
        string $table,
        string $column,
        string $driver,
        int $offsetMinutes,
        ?string $before,
        bool $filterByCreatedAt,
        bool $isTimestamp = false
    ): void {
        $baseQuery = DB::table($table)->whereNotNull($column);
        if ($before !== null) {
            $baseQuery->where($column, '<', $before);
            if ($filterByCreatedAt) {
                $baseQuery->where(function ($q) use ($before) {
                    $q->where('created_at', '<', $before)
                        ->orWhereNull('created_at');
                });
            }
        }

        if ($isTimestamp && in_array($driver, ['mysql', 'mariadb'], true)) {
            $baseQuery->where($column, '<', '2038-01-19 00:00:00');
        }

        if ($driver === 'sqlite') {
            $sign = $offsetMinutes >= 0 ? '+' : '';
            $baseQuery->update([
                $column => DB::raw("datetime(\"{$column}\", '{$sign}{$offsetMinutes} minutes')"),
            ]);
            return;
        }

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            $baseQuery->update([
                $column => DB::raw("DATE_ADD(`{$column}`, INTERVAL {$offsetMinutes} MINUTE)"),
            ]);
            return;
        }

        // Fallback driver generik berbasis Carbon
        $baseQuery
            ->select(['id', $column])
            ->orderBy('id')
            ->chunkById(200, function ($rows) use ($table, $column, $offsetMinutes) {
                foreach ($rows as $row) {
                    $shifted = Carbon::parse($row->{$column})->addMinutes($offsetMinutes)->format('Y-m-d H:i:s');
                    DB::table($table)->where('id', $row->id)->update([$column => $shifted]);
                }
            });
    }

    /**
     * Hitung baris DATE whitelist yang otomatis (date == tanggal UTC created_at) vs manual (dilewati).
     *
     * @return array{0: int, 1: int} [recomputedCount, skippedCount]
     */
    protected function countPureDateRows(string $table, string $column, string $driver, ?string $before): array
    {
        $base = DB::table($table)
            ->whereNotNull('created_at')
            ->whereNotNull($column);

        if ($before !== null) {
            $base->where('created_at', '<', $before);
        }

        $total = (clone $base)->count();
        if ($total === 0) {
            return [0, 0];
        }

        $eligible = clone $base;
        if ($table === 'journal_entries') {
            // Entri manual yang journalable_type-nya Account::class (mis. setoran pajak manual TaxPaymentController)
            // memiliki tanggal yang dipilih langsung oleh pengguna dan tidak boleh dihitung ulang.
            $eligible->where(function ($q) {
                $q->whereNull('journalable_type')
                    ->orWhere('journalable_type', '!=', Account::class);
            });
        }

        if ($driver === 'sqlite') {
            $recomputed = (clone $eligible)
                ->whereRaw("substr(\"{$column}\", 1, 10) = substr(\"created_at\", 1, 10)")
                ->count();
        } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
            $recomputed = (clone $eligible)
                ->whereRaw("`{$column}` = DATE(`created_at`)")
                ->count();
        } else {
            $recomputed = 0;
            (clone $eligible)->select(['id', $column, 'created_at'])->orderBy('id')->chunkById(200, function ($rows) use ($column, &$recomputed) {
                foreach ($rows as $row) {
                    if (substr((string) $row->{$column}, 0, 10) === substr((string) $row->created_at, 0, 10)) {
                        $recomputed++;
                    }
                }
            });
        }

        return [$recomputed, max(0, $total - $recomputed)];
    }

    /**
     * Hitung ulang kolom DATE whitelist menjadi tanggal lokal dari (created_at UTC + offset)
     * HANYA untuk baris yang nilai DATE lamanya == tanggal UTC dari created_at lama.
     */
    protected function recomputePureDateColumn(
        string $table,
        string $column,
        string $driver,
        int $offsetMinutes,
        ?string $before
    ): void {
        $base = DB::table($table)
            ->whereNotNull('created_at')
            ->whereNotNull($column);

        if ($before !== null) {
            $base->where('created_at', '<', $before);
        }

        if ($table === 'journal_entries') {
            $base->where(function ($q) {
                $q->whereNull('journalable_type')
                    ->orWhere('journalable_type', '!=', Account::class);
            });
        }

        if ($driver === 'sqlite') {
            $sign = $offsetMinutes >= 0 ? '+' : '';
            $base
                ->whereRaw("substr(\"{$column}\", 1, 10) = substr(\"created_at\", 1, 10)")
                ->update([
                    $column => DB::raw("substr(datetime(\"created_at\", '{$sign}{$offsetMinutes} minutes'), 1, 10)"),
                ]);
            return;
        }

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            $base
                ->whereRaw("`{$column}` = DATE(`created_at`)")
                ->update([
                    $column => DB::raw("DATE(DATE_ADD(`created_at`, INTERVAL {$offsetMinutes} MINUTE))"),
                ]);
            return;
        }

        $base
            ->select(['id', $column, 'created_at'])
            ->orderBy('id')
            ->chunkById(200, function ($rows) use ($table, $column, $offsetMinutes) {
                foreach ($rows as $row) {
                    if (substr((string) $row->{$column}, 0, 10) === substr((string) $row->created_at, 0, 10)) {
                        $shiftedDate = Carbon::parse($row->created_at)->addMinutes($offsetMinutes)->toDateString();
                        DB::table($table)->where('id', $row->id)->update([$column => $shiftedDate]);
                    }
                }
            });
    }
}
