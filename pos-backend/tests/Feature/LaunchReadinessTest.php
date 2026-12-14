<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\DatabaseVersionChecker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class LaunchReadinessTest extends TestCase
{
    use RefreshDatabase;

    private function applySafeBasePreflightConfig(): void
    {
        config([
            'app.key' => 'base64:' . base64_encode(str_repeat('a', 32)),
            'app.debug' => false,
            'app.url' => 'https://pos.example.com',
            'app.preflight_allow_old_db' => false,
            'mail.default' => 'smtp',
            'cache.default' => 'database',
            'sanctum.expiration' => 1440,
            'trustedproxy.proxies' => '127.0.0.1',
            'midtrans.server_key' => 'Mid-server-REAL-KEY-123',
            'midtrans.iris_api_key' => 'IRIS-REAL-KEY-123',
            'midtrans.is_production' => true,
            'cors.allowed_origins' => ['https://pos.example.com'],
            'broadcasting.default' => 'log',
        ]);
    }

    private function runPreflightWithMockedDbVersion(string $driver, string $versionString, bool $allowOldDb = false): array
    {
        $this->applySafeBasePreflightConfig();
        config(['app.preflight_allow_old_db' => $allowOldDb]);

        $originalEnv = $this->app['env'];
        $this->app->detectEnvironment(fn () => 'production');

        $checker = $this->partialMock(DatabaseVersionChecker::class, function ($mock) use ($driver, $versionString) {
            $mock->shouldReceive('getDriverName')->andReturn($driver);
            $mock->shouldReceive('getServerVersion')->andReturn($versionString);
        });
        $this->app->instance(DatabaseVersionChecker::class, $checker);

        try {
            $exitCode = Artisan::call('app:preflight');
            $output = Artisan::output();
        } finally {
            $this->app->detectEnvironment(fn () => $originalEnv);
        }

        return [$exitCode, $output];
    }

    #[Test]
    public function l1_preflight_passes_for_mysql_8_0_and_mariadb_10_11(): void
    {
        [$mysqlExit, $mysqlOut] = $this->runPreflightWithMockedDbVersion('mysql', '8.0.36');
        $this->assertSame(0, $mysqlExit, $mysqlOut);
        $this->assertStringContainsString('Preflight LULUS', $mysqlOut);

        [$mariaExit, $mariaOut] = $this->runPreflightWithMockedDbVersion('mariadb', '10.11.8-MariaDB-ubu2204');
        $this->assertSame(0, $mariaExit, $mariaOut);
        $this->assertStringContainsString('Preflight LULUS', $mariaOut);
    }

    #[Test]
    public function l1_preflight_fails_for_mariadb_10_4_24_and_mysql_5_7(): void
    {
        [$mariaExit, $mariaOut] = $this->runPreflightWithMockedDbVersion('mysql', '10.4.24-MariaDB');
        $this->assertNotSame(0, $mariaExit, $mariaOut);
        $this->assertStringContainsString('10.4.24', $mariaOut);
        $this->assertStringContainsString('10.6', $mariaOut);

        [$mysqlExit, $mysqlOut] = $this->runPreflightWithMockedDbVersion('mysql', '5.7.44');
        $this->assertNotSame(0, $mysqlExit, $mysqlOut);
        $this->assertStringContainsString('5.7.44', $mysqlOut);
        $this->assertStringContainsString('8.0', $mysqlOut);
    }

    #[Test]
    public function l1_preflight_allows_old_db_with_warning_when_env_flag_enabled(): void
    {
        [$exitCode, $output] = $this->runPreflightWithMockedDbVersion('mysql', '10.4.24-MariaDB', true);

        $this->assertSame(0, $exitCode, $output);
        $this->assertStringContainsString('PREFLIGHT_ALLOW_OLD_DB=true', $output);
        $this->assertStringContainsString('10.4.24', $output);
        $this->assertStringContainsString('10.6', $output);
        $this->assertStringContainsString('Preflight LULUS', $output);
    }

    #[Test]
    public function l1_preflight_skips_db_version_check_on_sqlite_and_testing_env(): void
    {
        $this->applySafeBasePreflightConfig();

        // Di lingkungan testing (default PHPUnit), getServerVersion tidak boleh dipanggil meskipun driver mysql
        $checker = $this->partialMock(DatabaseVersionChecker::class, function ($mock) {
            $mock->shouldReceive('getDriverName')->andReturn('mysql');
            $mock->shouldNotReceive('getServerVersion');
        });
        $this->app->instance(DatabaseVersionChecker::class, $checker);

        $exitCode = Artisan::call('app:preflight');
        $this->assertSame(0, $exitCode, Artisan::output());

        // Di lingkungan production dengan driver sqlite, getServerVersion juga dilewati
        $originalEnv = $this->app['env'];
        $this->app->detectEnvironment(fn () => 'production');
        $sqliteChecker = $this->partialMock(DatabaseVersionChecker::class, function ($mock) {
            $mock->shouldReceive('getDriverName')->andReturn('sqlite');
            $mock->shouldNotReceive('getServerVersion');
        });
        $this->app->instance(DatabaseVersionChecker::class, $sqliteChecker);

        try {
            $sqliteExit = Artisan::call('app:preflight');
            $this->assertSame(0, $sqliteExit, Artisan::output());
        } finally {
            $this->app->detectEnvironment(fn () => $originalEnv);
        }
    }

    #[Test]
    public function l2_create_developer_command_enforces_password_policy_and_creates_developer_interactively(): void
    {
        // 1. Password terlalu pendek (< 8 karakter sesuai PasswordPolicy untuk Developer) ditolak
        $this->artisan('app:create-developer', [
            'email' => 'dev.owner@example.com',
            'name' => 'Platform Owner',
        ])
            ->expectsQuestion('Masukkan password Developer (minimal 8 karakter)', 'short7!')
            ->expectsOutputToContain('minimal 8 karakter')
            ->assertExitCode(1);

        $this->assertNull(User::withoutGlobalScopes()->where('email', 'dev.owner@example.com')->first());

        // 2. Konfirmasi tidak cocok ditolak
        $this->artisan('app:create-developer', [
            'email' => 'dev.owner@example.com',
            'name' => 'Platform Owner',
        ])
            ->expectsQuestion('Masukkan password Developer (minimal 8 karakter)', 'DevSecure#2026')
            ->expectsQuestion('Konfirmasi password Developer', 'BedaPassword#2026')
            ->expectsOutputToContain('tidak cocok')
            ->assertExitCode(1);

        // 3. Password valid >= 8 karakter berhasil membuat Developer dengan store_id = null & email_verified_at terisi
        $this->artisan('app:create-developer', [
            'email' => 'dev.owner@example.com',
            'name' => 'Platform Owner',
        ])
            ->expectsQuestion('Masukkan password Developer (minimal 8 karakter)', 'DevSecure#2026')
            ->expectsQuestion('Konfirmasi password Developer', 'DevSecure#2026')
            ->expectsOutputToContain('Akun Developer berhasil dibuat')
            ->assertExitCode(0);

        $dev = User::withoutGlobalScopes()->where('email', 'dev.owner@example.com')->first();
        $this->assertNotNull($dev);
        $this->assertSame('Platform Owner', $dev->name);
        $this->assertNull($dev->store_id);
        $this->assertNotNull($dev->email_verified_at);
        $this->assertTrue($dev->hasRole('Developer'));
        $this->assertTrue(Hash::check('DevSecure#2026', $dev->password));

        // 4. Duplikat email ditolak
        $this->artisan('app:create-developer', [
            'email' => 'dev.owner@example.com',
            'name' => 'Duplicate Dev',
        ])
            ->expectsOutputToContain('sudah terdaftar')
            ->assertExitCode(1);

        // 5. Akun Developer baru bisa login lewat HTTP /api/v1/login
        $this->postJson('/api/v1/login', [
            'email' => 'dev.owner@example.com',
            'password' => 'DevSecure#2026',
        ])->assertOk()
            ->assertJsonPath('user.email', 'dev.owner@example.com');
    }
}
