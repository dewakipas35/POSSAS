<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

class DatabaseVersionChecker
{
    public const MIN_MYSQL_VERSION = '8.0.0';
    public const MIN_MYSQL_DISPLAY = '8.0';
    public const MIN_MARIADB_VERSION = '10.6.0';
    public const MIN_MARIADB_DISPLAY = '10.6';

    public function getDriverName(?string $connection = null): string
    {
        $conn = $connection ?: (string) config('database.default', '');
        $driver = (string) config("database.connections.{$conn}.driver", $conn);

        return strtolower(trim($driver));
    }

    public function getServerVersion(?string $connection = null): ?string
    {
        $row = DB::connection($connection)->selectOne('SELECT VERSION() AS version');

        if ($row === null || !isset($row->version)) {
            return null;
        }

        $version = trim((string) $row->version);

        return $version !== '' ? $version : null;
    }

    /**
     * Evaluasi string hasil `SELECT VERSION()` terhadap batas minimum produksi
     * (MySQL >= 8.0, MariaDB >= 10.6).
     *
     * @return array{
     *     engine: string,
     *     raw_version: string,
     *     detected_version: ?string,
     *     minimum_version: string,
     *     supported: bool
     * }
     */
    public function evaluate(string $rawVersion): array
    {
        $isMariaDb = str_contains(strtolower($rawVersion), 'mariadb');
        $engine = $isMariaDb ? 'MariaDB' : 'MySQL';
        $minVersion = $isMariaDb ? self::MIN_MARIADB_VERSION : self::MIN_MYSQL_VERSION;
        $minDisplay = $isMariaDb ? self::MIN_MARIADB_DISPLAY : self::MIN_MYSQL_DISPLAY;

        $detected = null;
        if (preg_match('/(\d+\.\d+(?:\.\d+)?)/', $rawVersion, $matches)) {
            $detected = $matches[1];
        }

        $supported = $detected !== null && version_compare($detected, $minVersion, '>=');

        return [
            'engine' => $engine,
            'raw_version' => $rawVersion,
            'detected_version' => $detected,
            'minimum_version' => $minDisplay,
            'supported' => $supported,
        ];
    }
}
