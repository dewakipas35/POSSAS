<?php

namespace Tests\Feature;

use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Sleep;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class AuditRound4R4LockTimeoutTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    #[Test]
    public function held_lock_on_otp_endpoint_returns_429_clean_json_without_internal_details(): void
    {
        $resetToken = 'R4_HELD_LOCK_TOKEN';
        $lockKey = 'otp_lock_reset_' . sha1($resetToken);

        Cache::put("reset_token_{$resetToken}", 'owner@example.com', 900);
        Cache::put("reset_token_otp_{$resetToken}", '123456', 900);

        // Tahan lock secara manual untuk mensimulasikan kontensi lock OTP
        $heldLock = Cache::lock($lockKey, 60);
        $this->assertTrue($heldLock->get());

        // Percepat timeout Lock::block() secara deterministik tanpa menunggu 10 detik nyata
        Carbon::setTestNow(Carbon::parse('2026-06-01 10:00:00'));
        Sleep::fake();
        Sleep::whenFakingSleep(function () {
            Carbon::setTestNow(now()->addSeconds(15));
        });

        try {
            $res = $this->postJson('/api/v1/auth/verify-reset-otp', [
                'reset_token' => $resetToken,
                'otp' => '123456',
            ]);

            $res->assertStatus(429);
            $res->assertJsonStructure(['message']);
            $body = (string) $res->getContent();
            $this->assertStringNotContainsString('LockTimeoutException', $body);
            $this->assertStringNotContainsString('trace', $body);
            $this->assertStringNotContainsString('vendor', $body);
        } finally {
            $heldLock->forceRelease();
        }
    }

    #[Test]
    public function held_lock_on_non_otp_endpoint_returns_503_with_retry_after_and_clean_json(): void
    {
        $lockKey = 'r4_manual_non_otp_lock';

        Route::middleware('api')->post('/api/v1/_test-r4-lock-timeout', function () use ($lockKey) {
            Cache::lock($lockKey, 30)->block(5, fn () => true);
            return response()->json(['ok' => true]);
        });

        $heldLock = Cache::lock($lockKey, 60);
        $this->assertTrue($heldLock->get());

        Carbon::setTestNow(Carbon::parse('2026-06-01 10:00:00'));
        Sleep::fake();
        Sleep::whenFakingSleep(function () {
            Carbon::setTestNow(now()->addSeconds(10));
        });

        try {
            $res = $this->postJson('/api/v1/_test-r4-lock-timeout');

            $res->assertStatus(503);
            $res->assertHeader('Retry-After');
            $res->assertJsonStructure(['message']);
            $body = (string) $res->getContent();
            $this->assertStringNotContainsString('LockTimeoutException', $body);
            $this->assertStringNotContainsString('trace', $body);
            $this->assertStringNotContainsString('vendor', $body);
        } finally {
            $heldLock->forceRelease();
        }
    }
}
