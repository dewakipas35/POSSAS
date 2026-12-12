<?php

use App\Http\Middleware\HttpEtagMiddleware;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__ . '/../routes/web.php',
        api: __DIR__ . '/../routes/api.php',
        apiPrefix: 'api/v1',
        commands: __DIR__ . '/../routes/console.php',
        health: '/up',
    )
    ->withBroadcasting(
        __DIR__ . '/../routes/channels.php',
        ['middleware' => ['auth:sanctum']],
    )
    ->withMiddleware(function (Middleware $middleware) {
        // Trusted Proxies dibaca otomatis oleh middleware bawaan TrustProxies dari config/trustedproxy.php
        // (cache-safe untuk `php artisan config:cache` dan mendukung HEADER_X_FORWARDED_PREFIX).

        $middleware->alias([
            'role' => \Spatie\Permission\Middleware\RoleMiddleware::class,
            'permission' => \Spatie\Permission\Middleware\PermissionMiddleware::class,
            'role_or_permission' => \Spatie\Permission\Middleware\RoleOrPermissionMiddleware::class,
            'etag' => HttpEtagMiddleware::class,
        ]);

        // Terapkan HTTP ETag (304 Not Modified) otomatis untuk seluruh API GET endpoints
        $middleware->appendToGroup('api', HttpEtagMiddleware::class);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        $exceptions->render(function (LockTimeoutException $e, Request $request) {
            $isOtpPath = $request->is(
                'api/*/auth/forgot-password',
                'api/*/auth/verify-reset-otp',
                'api/*/auth/reset-password',
                'api/*/register-store/request-otp',
                'api/*/register-store/verify-otp',
                'api/*/register-store/resend-otp',
                'api/*/users/request-contact-otp'
            ) || ($request->is('api/*/users/*') && $request->has('otp'));

            if ($isOtpPath) {
                return response()->json([
                    'message' => 'Permintaan verifikasi sedang diproses. Silakan coba lagi beberapa saat.',
                ], 429, ['Retry-After' => '5']);
            }

            return response()->json([
                'message' => 'Layanan sedang sibuk memproses permintaan lain. Silakan coba lagi sebentar lagi.',
            ], 503, ['Retry-After' => '5']);
        });

        $exceptions->shouldRenderJsonWhen(function (Request $request, Throwable $e) {
            return $request->is('api/*', 'broadcasting/*') || $request->expectsJson();
        });
    })->create();
