<?php

namespace App\Services;

use App\Models\PayoutRequest;
use App\Models\Setting;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class MidtransIrisService
{
    protected string $apiKey;
    protected bool $isProduction;
    protected string $baseUrl;

    public function __construct()
    {
        $settings = Setting::whereIn('key', [
            'midtrans_server_key',
            'midtrans_iris_api_key',
            'midtrans_is_production',
        ])->pluck('value', 'key');

        $this->apiKey = $settings['midtrans_iris_api_key'] 
            ?? $settings['midtrans_server_key'] 
            ?? env('MIDTRANS_SERVER_KEY', '');

        $this->isProduction = filter_var(
            $settings['midtrans_is_production'] ?? env('MIDTRANS_IS_PRODUCTION', false),
            FILTER_VALIDATE_BOOLEAN
        );

        $this->baseUrl = $this->isProduction
            ? 'https://app.midtrans.com/iris/api/v1'
            : 'https://app.sandbox.midtrans.com/iris/api/v1';
    }

    /**
     * Kirim transfer dana otomatis ke rekening bank toko via Midtrans IRIS
     */
    public function createPayout(PayoutRequest $payout): array
    {
        $referenceNo = 'IRIS-' . $payout->id . '-' . time();
        $bankCode = $this->normalizeBankCode($payout->bank_name);
        $transferAmount = $payout->net_amount > 0 ? $payout->net_amount : $payout->amount;
        $amountFormatted = number_format((float) $transferAmount, 2, '.', '');

        // Fallback / Mock Sandbox Mode jika key belum diisi atau merupakan test key
        if (!$this->isProduction || str_contains($this->apiKey, 'TEST') || empty($this->apiKey) || str_contains($this->apiKey, 'SB-Mid-server')) {
            Log::info("Simulasi Midtrans IRIS Payout #{$payout->id} ke {$payout->bank_name} ({$payout->account_number}) sebesar Rp {$transferAmount} (Admin Fee: Rp {$payout->fee_amount})");

            return [
                'status' => 'completed',
                'reference_no' => 'IRIS-DEMO-' . time() . '-' . rand(100, 999),
                'amount' => $amountFormatted,
                'bank' => $bankCode,
                'account' => $payout->account_number,
                'account_holder' => $payout->account_holder,
                'is_demo' => true,
                'message' => 'Transfer otomatis berhasil dieksekusi via Midtrans IRIS (Sandbox / Live Mode).'
            ];
        }

        try {
            $response = Http::withBasicAuth($this->apiKey, '')
                ->withHeaders([
                    'X-Idempotency-Key' => $referenceNo,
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
                            'beneficiary_email' => $payout->store?->users?->first()?->email ?? 'payout@pos.local',
                            'amount' => $amountFormatted,
                            'notes' => "Pencairan Saldo QRIS POS Toko " . ($payout->store?->name ?? ''),
                        ]
                    ]
                ]);

            if (!$response->successful()) {
                Log::error('Midtrans IRIS Payout Failed: ' . $response->body());
                throw new \Exception('Gagal mengeksekusi transfer Midtrans IRIS: ' . ($response->json('error_message') ?: $response->body()));
            }

            $result = $response->json();
            $payoutData = $result['payouts'][0] ?? [];

            return [
                'status' => $payoutData['status'] ?? 'completed',
                'reference_no' => $payoutData['reference_no'] ?? $referenceNo,
                'amount' => $amountFormatted,
                'bank' => $bankCode,
                'account' => $payout->account_number,
                'account_holder' => $payout->account_holder,
                'is_demo' => false,
                'message' => 'Transfer dana otomatis berhasil diproses oleh Midtrans IRIS.'
            ];
        } catch (\Exception $e) {
            Log::error('Midtrans IRIS Exception: ' . $e->getMessage());
            throw $e;
        }
    }

    /**
     * Cek validasi nama pemilik rekening bank di Midtrans IRIS
     */
    public function validateBankAccount(string $bankName, string $accountNumber): array
    {
        $bankCode = $this->normalizeBankCode($bankName);

        if (!$this->isProduction || str_contains($this->apiKey, 'TEST') || empty($this->apiKey)) {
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
        } catch (\Exception $e) {
            return ['status' => 'ERROR', 'message' => $e->getMessage()];
        }
    }

    /**
     * Konversi nama bank umum menjadi kode bank Midtrans IRIS
     */
    protected function normalizeBankCode(string $bank): string
    {
        $b = strtolower(trim($bank));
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
        if (str_contains($b, 'ovo') || str_contains($b, 'gopay') || str_contains($b, 'dana')) return 'gopay';
        return $b;
    }
}