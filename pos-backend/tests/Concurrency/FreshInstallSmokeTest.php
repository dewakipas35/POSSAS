<?php

namespace Tests\Concurrency;

use App\Mail\RegistrationOtpMail;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\User;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

#[Group('mysql-concurrency')]
#[Group('mysql')]
class FreshInstallSmokeTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $connection = (string) config('database.default');
        $database = (string) config("database.connections.{$connection}.database", '');

        if (!in_array($connection, ['mysql', 'mariadb'], true) || $database === '' || !str_ends_with($database, '_test')) {
            $this->markTestSkipped(
                "FreshInstallSmokeTest dilewati demi keamanan: wajib DB_CONNECTION=mysql|mariadb dan DB_DATABASE berakhiran '_test' " .
                "(terdeteksi: connection='{$connection}', database='{$database}')."
            );
        }
    }

    #[Test]
    public function l2_fresh_install_end_to_end_http_smoke_flow_preserves_balanced_journals(): void
    {
        // 1. Jalankan migrate:fresh + seeder bawaan pada database kosong *_test
        $exitCode = Artisan::call('migrate:fresh', [
            '--seed' => true,
            '--force' => true,
        ]);
        $this->assertSame(0, $exitCode, Artisan::output());

        // Buktikan secara eksplisit bahwa DatabaseSeeder bawaan TIDAK membuat akun Developer awal
        $this->assertSame(
            0,
            User::withoutGlobalScopes()->role('Developer')->count(),
            'DatabaseSeeder bawaan tidak membuat akun Developer; pembuatan Developer awal memakai `php artisan app:create-developer`.'
        );

        // 2. Registrasi toko lewat HTTP dengan OTP email di-fake
        Mail::fake();

        $ownerEmail = 'smoke.owner@example.com';
        $ownerPassword = 'SmokeOwner#2026';

        $requestOtpRes = $this->postJson('/api/v1/register-store/request-otp', [
            'store_name' => 'Toko Smoke Launch',
            'store_address' => 'Jl. Peluncuran No. 1',
            'owner_name' => 'Owner Smoke',
            'email' => $ownerEmail,
            'password' => $ownerPassword,
            'phone' => '081234567890',
            'verification_method' => 'email',
        ]);
        $requestOtpRes->assertOk();
        $registrationKey = (string) $requestOtpRes->json('registration_key');
        $this->assertNotEmpty($registrationKey);

        $capturedOtp = null;
        Mail::assertSent(RegistrationOtpMail::class, function (RegistrationOtpMail $mail) use ($ownerEmail, &$capturedOtp) {
            if (!$mail->hasTo($ownerEmail)) {
                return false;
            }
            $capturedOtp = (string) $mail->otp;
            return true;
        });
        $this->assertNotNull($capturedOtp, 'OTP email registrasi harus terkirim ke Mail::fake().');

        $verifyRes = $this->postJson('/api/v1/register-store/verify-otp', [
            'registration_key' => $registrationKey,
            'otp' => $capturedOtp,
        ]);
        $verifyRes->assertStatus(201);
        $storeId = (int) ($verifyRes->json('store.id') ?? $verifyRes->json('user.store_id'));
        $this->assertGreaterThan(0, $storeId);

        // 3. Login Superadmin lewat HTTP
        $loginRes = $this->postJson('/api/v1/login', [
            'email' => $ownerEmail,
            'password' => $ownerPassword,
        ]);
        $loginRes->assertOk();
        $token = (string) ($loginRes->json('access_token') ?? $loginRes->json('token'));
        $this->assertNotEmpty($token);

        // 3b. Suntik modal awal Kas Fisik (1101) Rp 200.000 lewat HTTP agar laci punya uang kembalian sah
        $kas1101Id = (int) Account::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->where('code', '1101')
            ->value('id');
        $this->withToken($token)->postJson('/api/v1/capital-deposits', [
            'account_id' => $kas1101Id,
            'type' => 'suntik',
            'amount' => 200000,
            'description' => 'Modal awal laci kasir smoke',
        ])->assertCreated();

        // 4. Buka sesi kasir lewat HTTP
        $openSessionRes = $this->withToken($token)->postJson('/api/v1/cashier-sessions/open', [
            'opening_balance' => 200000,
        ]);
        $openSessionRes->assertCreated();

        // 5. Buat kategori, produk, dan inisialisasi stok awal lewat HTTP
        $categoryRes = $this->withToken($token)->postJson('/api/v1/categories', [
            'name' => 'Minuman Smoke',
        ]);
        $categoryRes->assertCreated();
        $categoryId = (int) ($categoryRes->json('data.id') ?? $categoryRes->json('id'));
        $this->assertGreaterThan(0, $categoryId);

        $productRes = $this->withToken($token)->postJson('/api/v1/products', [
            'name' => 'Kopi Susu Smoke',
            'category_id' => $categoryId,
            'price' => 25000,
            'cost' => 10000,
        ]);
        $productRes->assertCreated();
        $productId = (int) ($productRes->json('data.id') ?? $productRes->json('id'));
        $this->assertGreaterThan(0, $productId);

        $adjustRes = $this->withToken($token)->postJson("/api/v1/products/{$productId}/adjust-stock", [
            'new_stock' => 10,
            'is_initial_stock' => true,
            'notes' => 'Stok awal smoke test peluncuran',
        ]);
        $adjustRes->assertOk();

        // 6. Ambil metode bayar Tunai dan buat penjualan tunai lewat HTTP
        $pmRes = $this->withToken($token)->getJson('/api/v1/payment-methods');
        $pmRes->assertOk();
        $pmList = $pmRes->json('data') ?? $pmRes->json();
        $cashMethod = collect($pmList)->first(fn ($pm) => strtolower((string) ($pm['type'] ?? '')) === 'cash' && ($pm['is_active'] ?? true));
        $this->assertNotNull($cashMethod, 'Metode pembayaran tunai bawaan toko wajib tersedia setelah StoreInitializerService.');

        $saleRes = $this->withToken($token)->postJson('/api/v1/sales', [
            'payment_method_id' => $cashMethod['id'],
            'details' => [
                [
                    'product_id' => $productId,
                    'quantity' => 2,
                ],
            ],
        ]);
        $saleRes->assertCreated();

        // 7. Tutup sesi kasir lewat HTTP (opening 200.000 + penjualan tunai 50.000 = 250.000)
        $closeRes = $this->withToken($token)->postJson('/api/v1/cashier-sessions/close', [
            'closing_balance' => 250000,
        ]);
        $closeRes->assertOk();

        // 8. Verifikasi keseimbangan jurnal akuntansi toko: SUM(debit) === SUM(credit) > 0
        $journalTotals = JournalEntry::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->selectRaw('COUNT(*) as entry_count, COALESCE(SUM(debit), 0) as total_debit, COALESCE(SUM(credit), 0) as total_credit')
            ->first();

        $this->assertNotNull($journalTotals);
        $this->assertGreaterThan(0, (int) $journalTotals->entry_count, 'Harus ada jurnal yang tercatat untuk stok awal dan penjualan tunai.');
        $this->assertGreaterThan(0.0, (float) $journalTotals->total_debit);
        $this->assertEqualsWithDelta(
            (float) $journalTotals->total_debit,
            (float) $journalTotals->total_credit,
            0.001,
            'Total SUM(debit) wajib sama persis dengan SUM(credit) pada journal_entries toko.'
        );
    }
}
