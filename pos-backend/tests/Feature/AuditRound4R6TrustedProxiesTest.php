<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class AuditRound4R6TrustedProxiesTest extends TestCase
{
    use RefreshDatabase;

    #[Test]
    public function trusted_proxies_config_exists_and_defaults_to_null_while_respecting_configured_proxy_ips(): void
    {
        // Pastikan file config/trustedproxy.php terdaftar agar aman dengan php artisan config:cache
        $this->assertTrue(array_key_exists('proxies', config('trustedproxy', [])));
        $this->assertNull(config('trustedproxy.proxies'));

        Route::middleware('api')->get('/api/v1/_test-r6-client-ip', function (Request $request) {
            return response()->json(['ip' => $request->ip()]);
        });

        // 1. Default kosong (null): X-Forwarded-For dari sembarang pengirim TIDAK dipercaya
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.1'])
            ->withHeaders(['X-Forwarded-For' => '203.0.113.55'])
            ->getJson('/api/v1/_test-r6-client-ip')
            ->assertOk()
            ->assertJsonPath('ip', '10.0.0.1');

        // 2. Saat proxy 10.0.0.1 dipercaya via config('trustedproxy.proxies'): X-Forwarded-For dari 10.0.0.1 dipercaya
        config(['trustedproxy.proxies' => ['10.0.0.1']]);

        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.1'])
            ->withHeaders(['X-Forwarded-For' => '203.0.113.55'])
            ->getJson('/api/v1/_test-r6-client-ip')
            ->assertOk()
            ->assertJsonPath('ip', '203.0.113.55');

        // 3. Pengirim dari IP proxy yang TIDAK terdaftar tetap tidak boleh memalsukan X-Forwarded-For
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.99'])
            ->withHeaders(['X-Forwarded-For' => '203.0.113.55'])
            ->getJson('/api/v1/_test-r6-client-ip')
            ->assertOk()
            ->assertJsonPath('ip', '10.0.0.99');
    }
}
