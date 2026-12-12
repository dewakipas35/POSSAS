<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('sanctum:prune-expired --hours=24')->daily();
Schedule::command('sales:cancel-orphan-gateway-sales')->everyFiveMinutes()->withoutOverlapping();
Schedule::command('payouts:sync-iris')->everyFiveMinutes()->withoutOverlapping();

if (app()->environment('testing')) {
    Artisan::command('test:concurrent-action {action} {payload} {--start-at=0}', function (string $action, string $payload) {
        $decoded = json_decode((string) base64_decode($payload, true), true);
        if (!is_array($decoded)) {
            $decoded = json_decode($payload, true) ?: [];
        }
        $startAt = (float) $this->option('start-at');
        $result = \Tests\Support\ConcurrentActionHandler::execute($action, $decoded, $startAt);
        $this->line(\Tests\Support\ConcurrentActionHandler::RESULT_PREFIX . json_encode($result));
    })->purpose('Internal test-only command for MySQL concurrency testing');
}
