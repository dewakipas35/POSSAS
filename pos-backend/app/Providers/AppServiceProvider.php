<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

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
        // Named RateLimiter untuk login: batas ketat per (identifier + IP) agar kasir berbeda di 1 Wi-Fi tidak saling mengunci,
        // disertai batas longgar per IP untuk mencegah serangan brute-force terdistribusi.
        RateLimiter::for('login', function (Request $request) {
            $storeCode = strtolower(trim((string) $request->input('store_code', '')));
            $username = strtolower(trim((string) $request->input('username', '')));
            $email = strtolower(trim((string) $request->input('email', '')));

            $identifierKey = ($storeCode !== '' && $username !== '')
                ? "cashier|{$storeCode}|{$username}"
                : 'user|' . ($email !== '' ? $email : ($username !== '' ? $username : 'anonymous'));

            $ip = (string) $request->ip();

            return [
                Limit::perMinute(5)->by($identifierKey . '|' . $ip),
                Limit::perMinute(60)->by('login_ip|' . $ip),
            ];
        });

        RateLimiter::for('otp-verify', function (Request $request) {
            $token = trim((string) $request->input('reset_token', ''));
            $ip = (string) $request->ip();
            return [
                Limit::perMinute(10)->by('otp_tok|' . ($token !== '' ? $token : 'missing') . '|' . $ip),
                Limit::perMinute(60)->by('otp_ip|' . $ip),
            ];
        });

        // Log hanya slow queries (>= 100ms) agar tidak membebani I/O disk pada setiap request.
        // Set DB_QUERY_LOGGING=true di .env bila ingin mengaktifkan log penuh untuk debugging.
        if ($this->app->environment('local')) {
            $logAllQueries = (bool) config('app.db_query_logging', false);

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