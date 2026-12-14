<?php

namespace App\Services;

use App\Models\PayoutRequest;
use App\Models\Setting;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class MidtransIrisService
{
    /** Pre-flight config error sebelum HTTP request dikirim (aman revert ke pending). */
    public const ERROR_CONFIG = 4000;

    /** IRIS secara eksplisit menolak request dengan HTTP 4xx (aman revert ke pending). */
    public const ERROR_CLIENT_REJECTED = 4400;

    /** Timeout / gangguan jaringan / HTTP 5xx (status transfer tidak pasti -> needs_reconciliation). */
    public const ERROR_UNCERTAIN_NETWORK = 5500;

    protected string $apiKey;
    protected bool $isProduction;
    protected string $baseUrl;

    public function __construct()
    {
        // Wajib hanya membaca pengaturan global platform (store_id IS NULL), khusus key IRIS (DILARANG fallback ke midtrans_server_key Snap)
        $settings = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->whereIn('key', [
                'midtrans_iris_api_key',
                'midtrans_is_production',
            ])
            ->pluck('value', 'key');

        $irisKey = trim((string) ($settings['midtrans_iris_api_key'] ?? ''));

        $this->apiKey = $irisKey !== ''
            ? $irisKey
            : trim((string) config('midtrans.iris_api_key', ''));

        $isProdSetting = $settings->get('midtrans_is_production');
        $this->isProduction = ($isProdSetting !== null && $isProdSetting !== '')
            ? filter_var($isProdSetting, FILTER_VALIDATE_BOOLEAN)
            : (bool) config('midtrans.is_production', false);

        $this->baseUrl = $this->isProduction
            ? 'https://app.midtrans.com/iris/api/v1'
            : 'https://app.sandbox.midtrans.com/iris/api/v1';
    }

    /**
     * Cek apakah key IRIS yang terpasang kosong atau key test/demo eksplisit.
     */
    protected function isInvalidOrTestKey(): bool
    {
        $key = trim($this->apiKey);
        if ($key === '') {
            return true;
        }

        return preg_match('/^(?:TEST|DEMO|FAKE|DUMMY|IRIS-TEST|IRIS-DEMO)/i', $key) === 1
            || in_array(strtoupper($key), ['TEST', 'DEMO'], true);
    }

    /**
     * Simulasi demo HANYA diperbolehkan di environment local/testing dan non-production.
     */
    protected function isDemoSimulationAllowed(): bool
    {
        return app()->environment(['local', 'testing']) && !$this->isProduction;
    }

    /**
     * Kirim transfer dana otomatis ke rekening bank toko via Midtrans IRIS
     */
    public function createPayout(PayoutRequest $payout): array
    {
        $idempotencyKey = $payout->idempotency_key ?: ('IRIS-PAYOUT-' . $payout->id);
        if ($payout->exists && empty($payout->idempotency_key)) {
            $payout->forceFill(['idempotency_key' => $idempotencyKey])->save();
        }

        $bankCode = $this->normalizeBankCode($payout->bank_name);
        $transferAmount = (float) ($payout->net_amount ?? 0);
        if ($transferAmount <= 0) {
            throw new \RuntimeException(
                'Nominal transfer bersih (net_amount) harus lebih besar dari 0.',
                self::ERROR_CLIENT_REJECTED
            );
        }
        $amountFormatted = number_format($transferAmount, 2, '.', '');

        if ($this->isInvalidOrTestKey()) {
            // Di production (APP_ENV=production atau isProduction=true), JANGAN PERNAH mengembalikan fake 'completed'
            if (!$this->isDemoSimulationAllowed()) {
                Log::error("Midtrans IRIS Payout #{$payout->id} dibatalkan: API key kosong/tidak valid di mode production.");
                throw new \RuntimeException(
                    'Konfigurasi API Key Midtrans IRIS kosong atau tidak valid untuk mode production.',
                    self::ERROR_CONFIG
                );
            }

            Log::info("Simulasi Midtrans IRIS Payout #{$payout->id} ke {$payout->bank_name} ({$payout->account_number}) sebesar Rp {$transferAmount} (Admin Fee: Rp {$payout->fee_amount})");

            return [
                'status' => 'completed',
                'reference_no' => 'IRIS-DEMO-' . $payout->id . '-' . time(),
                'idempotency_key' => $idempotencyKey,
                'amount' => $amountFormatted,
                'bank' => $bankCode,
                'account' => $payout->account_number,
                'account_holder' => $payout->account_holder,
                'is_demo' => true,
                'message' => 'Transfer otomatis berhasil dieksekusi via Midtrans IRIS (Sandbox / Demo Mode).'
            ];
        }

        $candidateEmail = trim((string) ($payout->user?->email ?? ''));
        if ($candidateEmail === '' || !filter_var($candidateEmail, FILTER_VALIDATE_EMAIL)) {
            $storeEmails = $payout->store
                ? $payout->store->users()
                    ->withoutGlobalScopes()
                    ->whereNotNull('email')
                    ->where('email', '!=', '')
                    ->pluck('email')
                : collect();

            $candidateEmail = '';
            foreach ($storeEmails as $email) {
                $trimmed = trim((string) $email);
                if ($trimmed !== '' && filter_var($trimmed, FILTER_VALIDATE_EMAIL)) {
                    $candidateEmail = $trimmed;
                    break;
                }
            }
        }
        $beneficiaryEmail = ($candidateEmail !== '' && filter_var($candidateEmail, FILTER_VALIDATE_EMAIL))
            ? $candidateEmail
            : 'payout@pos.local';

        $rawNotes = 'Pencairan Saldo QRIS POS Toko ' . ($payout->store?->name ?? '');
        $sanitizedNotes = trim((string) preg_replace('/\s+/', ' ', (string) preg_replace('/[^a-zA-Z0-9 ]+/', ' ', $rawNotes)));
        if ($sanitizedNotes === '') {
            $sanitizedNotes = 'Pencairan Saldo QRIS POS';
        }
        $sanitizedNotes = mb_substr($sanitizedNotes, 0, 100);

        try {
            $response = Http::withBasicAuth($this->apiKey, '')
                ->withHeaders([
                    'X-Idempotency-Key' => $idempotencyKey,
                    'Content-Type' => 'application/json',
                    'Accept' => 'application/json',
                ])
                ->timeout(25)
                ->post("{$this->baseUrl}/payouts", [
                    'payouts' => [
                        [
                            'beneficiary_name' => $payout->account_holder,
                            'beneficiary_account' => $payout->account_number,
                            'beneficiary_bank' => $bankCode,
                            'beneficiary_email' => $beneficiaryEmail,
                            'amount' => $amountFormatted,
                            'notes' => $sanitizedNotes,
                        ]
                    ]
                ]);
        } catch (ConnectionException $e) {
            Log::critical('Midtrans IRIS Connection/Timeout Exception (status uncertain)', [
                'payout_id' => $payout->id,
                'idempotency_key' => $idempotencyKey,
                'error' => $e->getMessage(),
            ]);
            throw $e;
        }

        if (!$response->successful()) {
            $httpStatus = $response->status();
            $errorDetail = $response->json('error_message') ?: $response->body();

            // 4xx -> Penolakan eksplisit dari IRIS (transfer pasti tidak dieksekusi)
            if ($httpStatus >= 400 && $httpStatus < 500) {
                Log::warning("Midtrans IRIS Payout Rejected (HTTP {$httpStatus})", [
                    'payout_id' => $payout->id,
                    'idempotency_key' => $idempotencyKey,
                    'http_status' => $httpStatus,
                    'body' => $response->body(),
                ]);
                throw new \RuntimeException(
                    "Permintaan transfer ditolak Midtrans IRIS (HTTP {$httpStatus}): {$errorDetail}",
                    self::ERROR_CLIENT_REJECTED
                );
            }

            // >= 500 -> Gangguan server IRIS, status transfer tidak dapat dipastikan
            Log::critical("Midtrans IRIS Payout Server Error / Uncertain (HTTP {$httpStatus})", [
                'payout_id' => $payout->id,
                'idempotency_key' => $idempotencyKey,
                'http_status' => $httpStatus,
                'body' => $response->body(),
            ]);
            throw new \RuntimeException(
                "Midtrans IRIS mengalami gangguan server (HTTP {$httpStatus}). Status transfer belum dapat dipastikan: {$errorDetail}",
                self::ERROR_UNCERTAIN_NETWORK
            );
        }

        $result = $response->json();
        $payoutData = $result['payouts'][0] ?? [];
        $irisStatus = strtolower(trim((string) ($payoutData['status'] ?? 'queued')));

        return [
            'status' => $irisStatus !== '' ? $irisStatus : 'queued',
            'reference_no' => $payoutData['reference_no'] ?? $idempotencyKey,
            'idempotency_key' => $idempotencyKey,
            'amount' => $amountFormatted,
            'bank' => $bankCode,
            'account' => $payout->account_number,
            'account_holder' => $payout->account_holder,
            'is_demo' => false,
            'message' => $irisStatus === 'completed'
                ? 'Transfer dana otomatis berhasil diselesaikan oleh Midtrans IRIS.'
                : "Permintaan transfer diterima Midtrans IRIS dengan status '{$irisStatus}'.",
        ];
    }

    /**
     * Ambil detail & status terkini payout dari Midtrans IRIS (GET /payouts/{reference_no}).
     */
    public function getPayoutDetails(string $referenceNo): array
    {
        $ref = trim($referenceNo);
        if ($ref === '') {
            throw new \RuntimeException('Reference number IRIS kosong.', self::ERROR_CONFIG);
        }

        if ($this->isInvalidOrTestKey()) {
            if (!$this->isDemoSimulationAllowed()) {
                throw new \RuntimeException(
                    'Konfigurasi API Key Midtrans IRIS kosong atau tidak valid untuk sinkronisasi status payout.',
                    self::ERROR_CONFIG
                );
            }

            return [
                'reference_no' => $ref,
                'status' => 'completed',
                'error_message' => null,
                'is_demo' => true,
                'raw' => ['reference_no' => $ref, 'status' => 'completed'],
            ];
        }

        try {
            $response = Http::withBasicAuth($this->apiKey, '')
                ->withHeaders([
                    'Accept' => 'application/json',
                ])
                ->timeout(15)
                ->get("{$this->baseUrl}/payouts/" . rawurlencode($ref));
        } catch (ConnectionException $e) {
            Log::warning("Midtrans IRIS getPayoutDetails timeout/network error for {$ref}: " . $e->getMessage());
            throw $e;
        }

        if (!$response->successful()) {
            $httpStatus = $response->status();
            $detail = $response->json('error_message') ?: $response->body();
            throw new \RuntimeException(
                "Gagal mengambil status payout IRIS (HTTP {$httpStatus}): {$detail}",
                $httpStatus >= 400 && $httpStatus < 500 ? self::ERROR_CLIENT_REJECTED : self::ERROR_UNCERTAIN_NETWORK
            );
        }

        $body = $response->json();
        $status = strtolower(trim((string) ($body['status'] ?? 'processing')));

        return [
            'reference_no' => (string) ($body['reference_no'] ?? $ref),
            'status' => $status !== '' ? $status : 'processing',
            'error_message' => $body['error_message'] ?? null,
            'is_demo' => false,
            'raw' => is_array($body) ? $body : [],
        ];
    }

    /**
     * Cek validasi nama pemilik rekening bank di Midtrans IRIS
     */
    public function validateBankAccount(string $bankName, string $accountNumber): array
    {
        $bankCode = $this->normalizeBankCode($bankName);

        if ($this->isInvalidOrTestKey()) {
            if (!$this->isDemoSimulationAllowed()) {
                throw new \RuntimeException(
                    'Konfigurasi API Key Midtrans IRIS kosong atau tidak valid untuk validasi rekening pada mode production.',
                    self::ERROR_CONFIG
                );
            }

            return [
                'account_name' => 'Pemilik Rekening Terverifikasi',
                'account_no' => $accountNumber,
                'bank_name' => strtoupper($bankCode),
                'status' => 'VALID'
            ];
        }

        try {
            $response = Http::withBasicAuth($this->apiKey, '')
                ->timeout(15)
                ->get("{$this->baseUrl}/account_validation", [
                    'bank' => $bankCode,
                    'account' => $accountNumber
                ]);

            if ($response->successful()) {
                return $response->json();
            }
            return ['status' => 'UNKNOWN'];
        } catch (\Throwable $e) {
            return ['status' => 'ERROR', 'message' => $e->getMessage()];
        }
    }

    /**
     * Daftar kode bank / e-wallet yang didukung oleh Midtrans IRIS.
     */
    public const SUPPORTED_BANK_CODES = [
        'bca', 'mandiri', 'bni', 'bri', 'cimb', 'permata', 'danamon',
        'bsi', 'jago', 'seabank', 'gopay', 'ovo', 'dana', 'shopeepay', 'linkaja',
        'maybank', 'ocbc', 'panin', 'uob', 'hsbc', 'mega', 'btn', 'sinarmas', 'bukopin',
    ];

    /**
     * Resolusi nama bank ke kode bank resmi Midtrans IRIS, atau null jika bank tidak dikenal.
     */
    public static function resolveBankCode(?string $bank): ?string
    {
        $b = strtolower(trim((string) ($bank ?? '')));
        if ($b === '') {
            return null;
        }
        if (str_contains($b, 'bca')) return 'bca';
        if (str_contains($b, 'mandiri')) return 'mandiri';
        if (str_contains($b, 'bni')) return 'bni';
        if (str_contains($b, 'bri')) return 'bri';
        if (str_contains($b, 'cimb')) return 'cimb';
        if (str_contains($b, 'permata')) return 'permata';
        if (str_contains($b, 'danamon')) return 'danamon';
        if (str_contains($b, 'bsi') || str_contains($b, 'syariah')) return 'bsi';
        if (str_contains($b, 'jago')) return 'jago';
        if (str_contains($b, 'seabank')) return 'seabank';
        if (str_contains($b, 'gopay')) return 'gopay';
        if (str_contains($b, 'ovo')) return 'ovo';
        if (str_contains($b, 'dana')) return 'dana';
        if (str_contains($b, 'shopeepay')) return 'shopeepay';
        if (str_contains($b, 'linkaja')) return 'linkaja';
        if (str_contains($b, 'maybank')) return 'maybank';
        if (str_contains($b, 'ocbc')) return 'ocbc';
        if (str_contains($b, 'panin')) return 'panin';
        if (str_contains($b, 'uob')) return 'uob';
        if (str_contains($b, 'hsbc')) return 'hsbc';
        if (str_contains($b, 'mega')) return 'mega';
        if (str_contains($b, 'btn')) return 'btn';
        if (str_contains($b, 'sinarmas')) return 'sinarmas';
        if (str_contains($b, 'bukopin') || str_contains($b, 'kb bank')) return 'bukopin';

        if (in_array($b, self::SUPPORTED_BANK_CODES, true)) {
            return $b;
        }

        return null;
    }

    /**
     * Konversi nama bank umum menjadi kode bank Midtrans IRIS; tolak jika bank tidak dikenal.
     */
    protected function normalizeBankCode(string $bank): string
    {
        $code = self::resolveBankCode($bank);
        if ($code === null) {
            throw new \RuntimeException(
                "Nama bank tujuan '{$bank}' tidak dikenali / belum didukung oleh Midtrans IRIS.",
                self::ERROR_CLIENT_REJECTED
            );
        }
        return $code;
    }
}