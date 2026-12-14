<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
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
        // Batasi parameter rute numerik ke digit positif (kecuali {code} pada vouchers/check/{code})
        Route::patterns([
            'id' => '[0-9]+',
            'store' => '[0-9]+',
            'sale' => '[0-9]+',
            'user' => '[0-9]+',
            'category' => '[0-9]+',
            'supplier' => '[0-9]+',
            'product' => '[0-9]+',
            'material' => '[0-9]+',
            'voucher' => '[0-9]+',
            'expense_category' => '[0-9]+',
            'account' => '[0-9]+',
            'payment_method' => '[0-9]+',
            'productPlanning' => '[0-9]+',
            'product_planning' => '[0-9]+',
            'production_planning' => '[0-9]+',
            'production' => '[0-9]+',
            'expense' => '[0-9]+',
        ]);

        // Named RateLimiter untuk login: batas ketat per (identifier + IP) agar kasir berbeda di 1 Wi-Fi tidak saling mengunci,
        // disertai batas longgar per IP untuk mencegah serangan brute-force terdistribusi.
        RateLimiter::for('login', function (Request $request) {
            $scalarString = static fn (mixed $value): string => is_scalar($value) ? strtolower(trim((string) $value)) : '';
            $storeCode = $scalarString($request->input('store_code', ''));
            $username = $scalarString($request->input('username', ''));
            $email = $scalarString($request->input('email', ''));
            $identifier = $scalarString($request->input('identifier', ''));

            $primaryIdentity = $email !== ''
                ? $email
                : ($username !== '' ? $username : ($identifier !== '' ? $identifier : 'anonymous'));

            $identifierKey = ($storeCode !== '' && $username !== '')
                ? "cashier|{$storeCode}|{$username}"
                : 'user|' . $primaryIdentity;

            $ip = (string) $request->ip();

            return [
                Limit::perMinute(5)->by($identifierKey . '|' . $ip),
                Limit::perMinute(60)->by('login_ip|' . $ip),
            ];
        });

        RateLimiter::for('otp-verify', function (Request $request) {
            $rawToken = $request->input('reset_token', '');
            $token = is_scalar($rawToken) ? trim((string) $rawToken) : '';
            $ip = (string) $request->ip();
            return [
                Limit::perMinute(10)->by('otp_tok|' . ($token !== '' ? $token : 'missing') . '|' . $ip),
                Limit::perMinute(60)->by('otp_ip|' . $ip),
            ];
        });

        // Named RateLimiter terpisah per endpoint agar bucket tidak saling berbagi
        RateLimiter::for('register-store-legacy', fn (Request $request) => Limit::perMinute(5)->by('register-store-legacy|' . $request->ip()));
        RateLimiter::for('register-store-check', fn (Request $request) => Limit::perMinute(15)->by('register-store-check|' . $request->ip()));
        RateLimiter::for('register-store-request-otp', fn (Request $request) => Limit::perMinute(5)->by('register-store-request-otp|' . $request->ip()));
        RateLimiter::for('register-store-resend-otp', fn (Request $request) => Limit::perMinute(5)->by('register-store-resend-otp|' . $request->ip()));
        RateLimiter::for('register-store-verify-otp', fn (Request $request) => Limit::perMinute(5)->by('register-store-verify-otp|' . $request->ip()));
        RateLimiter::for('forgot-password', fn (Request $request) => Limit::perMinute(10)->by('forgot-password|' . $request->ip()));
        RateLimiter::for('request-contact-otp', fn (Request $request) => Limit::perMinute(5)->by('request-contact-otp|' . ($request->user()?->id ?: $request->ip())));
        RateLimiter::for('users-update', fn (Request $request) => Limit::perMinute(10)->by('users-update|' . ($request->user()?->id ?: $request->ip())));
        RateLimiter::for('chatbot', fn (Request $request) => Limit::perMinute(20)->by('chatbot|' . ($request->user()?->id ?: $request->ip())));
        RateLimiter::for('reset-store', fn (Request $request) => Limit::perMinutes(5, 3)->by('reset-store|' . ($request->user()?->id ?: $request->ip())));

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