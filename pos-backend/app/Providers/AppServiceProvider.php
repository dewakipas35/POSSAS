<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Increase memory limit temporarily
        if ($this->app->environment('local')) {
            ini_set('memory_limit', '2048M');
            ini_set('max_execution_time', 300);
        }
    }

    public function boot(): void
    {
        // Log hanya slow queries (>= 100ms) agar tidak membebani I/O disk pada setiap request.
        // Set DB_QUERY_LOGGING=true di .env bila ingin mengaktifkan log penuh untuk debugging.
        if ($this->app->environment('local')) {
            $logAllQueries = filter_var(env('DB_QUERY_LOGGING', false), FILTER_VALIDATE_BOOLEAN);

            DB::listen(function ($query) use ($logAllQueries) {
                $memoryUsage = memory_get_usage(true) / 1024 / 1024; // MB

                if ($logAllQueries || $query->time >= 100) {
                    Log::info($query->time >= 100 ? 'Slow DB Query' : 'DB Query', [
                        'sql' => $query->sql,
                        'time' => $query->time . 'ms',
                        'memory' => round($memoryUsage, 2) . 'MB',
                    ]);
                }

                // Alert jika memory usage tinggi
                if ($memoryUsage > 500) { // 500MB
                    Log::warning('High Memory Usage Detected', [
                        'memory_usage' => round($memoryUsage, 2) . 'MB',
                        'sql' => $query->sql,
                        'bindings' => $query->bindings,
                    ]);
                }
            });
        }
    }
}