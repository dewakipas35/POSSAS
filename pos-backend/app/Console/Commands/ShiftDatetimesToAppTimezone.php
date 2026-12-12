<?php

namespace App\Console\Commands;

use App\Models\Setting;
use Carbon\Carbon;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class ShiftDatetimesToAppTimezone extends Command
{
    public const MARKER_KEY = 'app_timezone_shifted_marker';

    protected $signature = 'app:shift-datetimes-to-app-timezone
                            {--dry-run : Simulasikan pergeseran waktu tanpa menulis perubahan ke database}
                            {--confirm : Konfirmasi eksekusi permanen setelah backup database dan maintenance mode}';

    protected $description = 'Geser data kolom datetime/timestamp lama dari UTC ke APP_TIMEZONE (sekali jalan, dengan marker idempoten).';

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
        $targetTz = (string) config('app.timezone', 'Asia/Jakarta');
        $offsetMinutes = (int) Carbon::now($targetTz)->utcOffset();

        $this->warn('PERINGATAN: Sebelum menjalankan command ini di production, WAJIB backup database penuh dan aktifkan maintenance mode (`php artisan down`).');
        $this->line("Target timezone : {$targetTz} (offset: +{$offsetMinutes} menit / " . round($offsetMinutes / 60, 2) . ' jam)');

        if ($offsetMinutes === 0) {
            $this->error("APP_TIMEZONE ({$targetTz}) memiliki offset 0 terhadap UTC. Tidak ada pergeseran yang diperlukan.");
            return self::FAILURE;
        }

        // Cek marker sekali-jalan
        $existingMarker = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->where('key', self::MARKER_KEY)
            ->first();

        if ($existingMarker) {
            $this->error("DITOLAK: Pergeseran timezone sudah pernah dijalankan sebelumnya (marker: {$existingMarker->value}). Command ini hanya boleh dijalankan satu kali.");
            return self::FAILURE;
        }

        if (!$dryRun && !$confirm) {
            $this->error('Eksekusi dibatalkan: gunakan --dry-run untuk simulasi atau tambahkan --confirm setelah backup database & maintenance mode.');
            return self::FAILURE;
        }

        $driver = DB::getDriverName();
        $tables = Schema::getTables();
        $summaryRows = [];

        $work = function () use ($tables, $driver, $offsetMinutes, $dryRun, $targetTz, &$summaryRows) {
            foreach ($tables as $tableInfo) {
                $tableName = is_array($tableInfo) ? ($tableInfo['name'] ?? '') : (string) $tableInfo;
                if ($tableName === '' || in_array($tableName, $this->excludedTables, true)) {
                    continue;
                }

                $columns = Schema::getColumns($tableName);
                $datetimeCols = [];
                $pureDateCols = [];
                $hasCreatedAt = false;

                foreach ($columns as $col) {
                    $colName = $col['name'] ?? '';
                    $typeName = strtolower((string) ($col['type_name'] ?? ''));
                    $fullType = strtolower((string) ($col['type'] ?? ''));

                    if ($colName === 'created_at') {
                        $hasCreatedAt = true;
                    }

                    if (
                        in_array($typeName, ['datetime', 'timestamp'], true)
                        || str_contains($fullType, 'datetime')
                        || str_contains($fullType, 'timestamp')
                    ) {
                        $datetimeCols[] = $colName;
                    } elseif ($typeName === 'date' || $fullType === 'date') {
                        $pureDateCols[] = $colName;
                    }
                }

                foreach ($datetimeCols as $colName) {
                    $count = DB::table($tableName)->whereNotNull($colName)->count();
                    if ($count === 0) {
                        continue;
                    }

                    if (!$dryRun) {
                        $this->shiftDatetimeColumn($tableName, $colName, $driver, $offsetMinutes);
                    }

                    $summaryRows[] = [$tableName, $colName, "datetime (+{$offsetMinutes}m)", (string) $count];
                }

                if ($hasCreatedAt && !empty($pureDateCols)) {
                    foreach ($pureDateCols as $colName) {
                        $count = DB::table($tableName)
                            ->whereNotNull('created_at')
                            ->whereNotNull($colName)
                            ->count();
                        if ($count === 0) {
                            continue;
                        }

                        if (!$dryRun) {
                            $this->recomputePureDateColumn($tableName, $colName, $driver);
                        }

                        $summaryRows[] = [$tableName, $colName, 'date (recomputed from created_at)', (string) $count];
                    }
                }
            }

            if (!$dryRun) {
                Setting::withoutGlobalScopes()->updateOrCreate(
                    ['store_id' => null, 'key' => self::MARKER_KEY],
                    ['value' => now()->toIso8601String() . "|tz={$targetTz}|offset={$offsetMinutes}m"]
                );
            }
        };

        if ($dryRun) {
            $work();
        } else {
            DB::transaction($work);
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

    protected function shiftDatetimeColumn(string $table, string $column, string $driver, int $offsetMinutes): void
    {
        if ($driver === 'sqlite') {
            $sign = $offsetMinutes >= 0 ? '+' : '';
            DB::table($table)
                ->whereNotNull($column)
                ->update([
                    $column => DB::raw("datetime(\"{$column}\", '{$sign}{$offsetMinutes} minutes')"),
                ]);
            return;
        }

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::table($table)
                ->whereNotNull($column)
                ->update([
                    $column => DB::raw("DATE_ADD(`{$column}`, INTERVAL {$offsetMinutes} MINUTE)"),
                ]);
            return;
        }

        // Fallback driver generik berbasis Carbon
        DB::table($table)
            ->whereNotNull($column)
            ->select(['id', $column])
            ->orderBy('id')
            ->chunkById(200, function ($rows) use ($table, $column, $offsetMinutes) {
                foreach ($rows as $row) {
                    $shifted = Carbon::parse($row->{$column})->addMinutes($offsetMinutes)->format('Y-m-d H:i:s');
                    DB::table($table)->where('id', $row->id)->update([$column => $shifted]);
                }
            });
    }

    protected function recomputePureDateColumn(string $table, string $column, string $driver): void
    {
        if ($driver === 'sqlite') {
            DB::table($table)
                ->whereNotNull('created_at')
                ->whereNotNull($column)
                ->update([
                    $column => DB::raw('substr("created_at", 1, 10)'),
                ]);
            return;
        }

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::table($table)
                ->whereNotNull('created_at')
                ->whereNotNull($column)
                ->update([
                    $column => DB::raw('DATE(`created_at`)'),
                ]);
            return;
        }

        DB::table($table)
            ->whereNotNull('created_at')
            ->whereNotNull($column)
            ->select(['id', 'created_at'])
            ->orderBy('id')
            ->chunkById(200, function ($rows) use ($table, $column) {
                foreach ($rows as $row) {
                    DB::table($table)
                        ->where('id', $row->id)
                        ->update([$column => Carbon::parse($row->created_at)->toDateString()]);
                }
            });
    }
}
