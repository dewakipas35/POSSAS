<?php

namespace App\Services;

use App\Models\Sale;
use App\Models\Setting;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class MidtransService
{
    protected string $serverKey;
    protected string $clientKey;
    protected bool $isProduction;
    protected bool $isCustomStore;

    public function __construct()
    {
        $this->forStore(auth('sanctum')->user()?->store_id ?? auth()->user()?->store_id);
    }

    public function forGlobal(): self
    {
        // Gunakan HANYA master developer setting global (store_id IS NULL) atau config('midtrans.*')
        // JANGAN pernah mengambil credential milik store manapun.
        $serverKeySetting = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->where('key', 'midtrans_server_key')
            ->first();
        $clientKeySetting = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->where('key', 'midtrans_client_key')
            ->first();
        $isProdSetting = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->where('key', 'midtrans_is_production')
            ->first();

        $this->isCustomStore = false;
        $this->serverKey = $serverKeySetting?->value ?: (string) config('midtrans.server_key', '');
        $this->clientKey = $clientKeySetting?->value ?: (string) config('midtrans.client_key', '');
        $this->isProduction = ($isProdSetting !== null && $isProdSetting->value !== '')
            ? filter_var($isProdSetting->value, FILTER_VALIDATE_BOOLEAN)
            : (bool) config('midtrans.is_production', false);

        return $this;
    }

    public function forCustomStore(int $storeId): self
    {
        $serverKeySetting = Setting::withoutGlobalScopes()->where('store_id', $storeId)->where('key', 'midtrans_server_key')->first();
        $clientKeySetting = Setting::withoutGlobalScopes()->where('store_id', $storeId)->where('key', 'midtrans_client_key')->first();
        $isProdSetting = Setting::withoutGlobalScopes()->where('store_id', $storeId)->where('key', 'midtrans_is_production')->first();

        $this->isCustomStore = true;
        $this->serverKey = (string) ($serverKeySetting?->value ?? '');
        $this->clientKey = (string) ($clientKeySetting?->value ?? '');
        $this->isProduction = filter_var($isProdSetting?->value ?? false, FILTER_VALIDATE_BOOLEAN);

        return $this;
    }

    /**
     * Pilih kredensial Midtrans secara ketat berdasarkan gateway_type milik transaksi Sale:
     * - 'store_custom' -> HANYA key milik toko (tanpa fallback ke key global)
     * - 'platform_developer' / null / legacy -> HANYA key global platform
     */
    public function forSale(Sale $sale): self
    {
        if ($sale->gateway_type === 'store_custom') {
            return $this->forCustomStore((int) $sale->store_id);
        }

        return $this->forGlobal();
    }

    public function forStore(?int $storeId): self
    {
        if ($storeId) {
            $serverKeySetting = Setting::withoutGlobalScopes()->where('store_id', $storeId)->where('key', 'midtrans_server_key')->first();
            $clientKeySetting = Setting::withoutGlobalScopes()->where('store_id', $storeId)->where('key', 'midtrans_client_key')->first();
            $isProdSetting = Setting::withoutGlobalScopes()->where('store_id', $storeId)->where('key', 'midtrans_is_production')->first();

            if (!empty($serverKeySetting?->value)) {
                $this->isCustomStore = true;
                $this->serverKey = $serverKeySetting->value;
                $this->clientKey = $clientKeySetting?->value ?: '';
                $this->isProduction = filter_var($isProdSetting?->value ?? false, FILTER_VALIDATE_BOOLEAN);
                return $this;
            }
        }

        return $this->forGlobal();
    }

    public function isCustomStore(): bool
    {
        return $this->isCustomStore;
    }

    public function getServerKey(): string
    {
        return $this->serverKey;
    }

    public function getClientKey(): string
    {
        return $this->clientKey;
    }

    public function isProduction(): bool
    {
        return $this->isProduction;
    }

    public function getSnapUrl(): string
    {
        return $this->isProduction
            ? 'https://app.midtrans.com/snap/v1/transactions'
            : 'https://app.sandbox.midtrans.com/snap/v1/transactions';
    }

    public function getSnapJsUrl(): string
    {
        return $this->isProduction
            ? 'https://app.midtrans.com/snap/snap.js'
            : 'https://app.sandbox.midtrans.com/snap/snap.js';
    }

    public function getApiBaseUrl(): string
    {
        return $this->isProduction
            ? 'https://api.midtrans.com/v2'
            : 'https://api.sandbox.midtrans.com/v2';
    }

    /**
     * Generate Midtrans Snap Token for a Sale
     */
    public function createSnapTransaction(Sale $sale): array
    {
        if (!empty($sale->gateway_type)) {
            $this->forSale($sale);
        } else {
            $this->forStore($sale->store_id);
        }

        $orderId = !empty($sale->midtrans_order_id)
            ? (string) $sale->midtrans_order_id
            : ('POS-' . $sale->id . '-' . time());
        $grossAmount = (int) round($sale->final_amount);

        $itemDetails = [];
        foreach ($sale->details as $detail) {
            $product = $detail->product;
            $itemDetails[] = [
                'id' => (string) $product->id,
                'price' => (int) round($detail->price_per_unit),
                'quantity' => (int) $detail->quantity,
                'name' => mb_substr($product->name, 0, 50),
            ];
        }

        // Jika ada diskon voucher, tambahkan baris diskon negatif
        if ($sale->discount_amount > 0) {
            $itemDetails[] = [
                'id' => 'DISCOUNT',
                'price' => -(int) round($sale->discount_amount),
                'quantity' => 1,
                'name' => mb_substr('Diskon Voucher (' . ($sale->voucher_code ?: 'Promo') . ')', 0, 50),
            ];
        }

        // Jika ada PPN yang dibulatkan, pastikan total item details persis sama dengan grossAmount
        $totalItemsPrice = array_sum(array_map(fn($i) => $i['price'] * $i['quantity'], $itemDetails));
        $diff = $grossAmount - $totalItemsPrice;
        if ($diff !== 0) {
            $itemDetails[] = [
                'id' => 'ADJUSTMENT',
                'price' => $diff,
                'quantity' => 1,
                'name' => 'Penyesuaian Pajak/Pembulatan',
            ];
        }

        $payload = [
            'transaction_details' => [
                'order_id' => $orderId,
                'gross_amount' => $grossAmount,
            ],
            'item_details' => $itemDetails,
            'customer_details' => [
                'first_name' => 'Pelanggan POS',
                'email' => 'customer@pos.local',
            ],
            'callbacks' => [
                'finish' => url('/'),
            ],
            'enabled_payments' => [
                'other_qris',
                'gopay',
                'shopeepay',
                'bca_va',
                'bni_va',
                'bri_va',
                'mandiri_va',
                'permata_va',
                'credit_card',
            ],
        ];

        $response = Http::withBasicAuth($this->serverKey, '')
            ->timeout(5)
            ->post($this->getSnapUrl(), $payload);

        if (!$response->successful()) {
            Log::warning('Midtrans Snap API Notice: ' . $response->body());

            // Fallback token demo HANYA diizinkan di local/testing non-production dengan key kosong atau eksplisit TEST/DEMO
            // (Key Sandbox nyata SB-Mid-server-* TIDAK boleh menelan error menjadi token demo palsu)
            $isDemoKey = empty($this->serverKey)
                || str_contains($this->serverKey, 'TEST')
                || str_contains($this->serverKey, 'DEMO');

            if (!$this->isProduction && app()->environment(['local', 'testing']) && $isDemoKey) {
                return [
                    'token' => 'DEMO-SNAP-' . $orderId,
                    'redirect_url' => '#',
                    'order_id' => $orderId,
                    'gross_amount' => $grossAmount,
                    'client_key' => $this->clientKey ?: 'SB-Mid-client-DEMO',
                    'snap_js_url' => $this->getSnapJsUrl(),
                    'is_demo' => true,
                ];
            }

            throw new \Exception('Gagal menghubungi server Midtrans: ' . ($response->json('error_messages.0') ?: $response->body()));
        }

        $result = $response->json();

        return [
            'token' => $result['token'] ?? null,
            'redirect_url' => $result['redirect_url'] ?? null,
            'order_id' => $orderId,
            'gross_amount' => $grossAmount,
            'client_key' => $this->clientKey,
            'snap_js_url' => $this->getSnapJsUrl(),
            'is_demo' => false,
        ];
    }

    /**
     * Verify Midtrans Webhook SHA512 Signature Hash
     */
    public function verifySignature(string $orderId, string $statusCode, string $grossAmount, string $signatureKey): bool
    {
        if (
            empty($this->serverKey) ||
            $orderId === '' ||
            $statusCode === '' ||
            $grossAmount === '' ||
            $signatureKey === ''
        ) {
            return false;
        }

        $expected = hash('sha512', $orderId . $statusCode . $grossAmount . $this->serverKey);
        return hash_equals($expected, $signatureKey);
    }

    /**
     * Check transaction status directly from Midtrans API with structured error distinction
     * (404 not_found vs transient 5xx/timeout/network failure).
     *
     * @return array{ok: bool, not_found: bool, http_status: int, data: ?array}
     */
    public function checkStatusDetailed(string $orderId): array
    {
        if (empty($this->serverKey) || str_starts_with($orderId, 'DEMO-')) {
            return [
                'ok' => false,
                'not_found' => false,
                'http_status' => 0,
                'data' => null,
            ];
        }

        $url = "{$this->getApiBaseUrl()}/{$orderId}/status";
        try {
            $response = Http::withBasicAuth($this->serverKey, '')
                ->timeout(4)
                ->get($url);

            $httpStatus = $response->status();
            $body = $response->json();
            $bodyStatusCode = is_array($body) ? (string) ($body['status_code'] ?? '') : '';

            if ($httpStatus === 404 || $bodyStatusCode === '404') {
                return [
                    'ok' => false,
                    'not_found' => true,
                    'http_status' => 404,
                    'data' => is_array($body) ? $body : null,
                ];
            }

            if ($response->successful() && is_array($body)) {
                return [
                    'ok' => true,
                    'not_found' => false,
                    'http_status' => $httpStatus,
                    'data' => $body,
                ];
            }

            return [
                'ok' => false,
                'not_found' => false,
                'http_status' => $httpStatus,
                'data' => null,
            ];
        } catch (\Throwable $e) {
            Log::warning("Midtrans checkStatus network/timeout notice: " . $e->getMessage());
            return [
                'ok' => false,
                'not_found' => false,
                'http_status' => 0,
                'data' => null,
            ];
        }
    }

    /**
     * Check transaction status directly from Midtrans API
     */
    public function checkStatus(string $orderId): ?array
    {
        $res = $this->checkStatusDetailed($orderId);
        return $res['ok'] ? $res['data'] : null;
    }

    /**
     * Alias untuk checkStatus() guna konsistensi pemanggilan status transaksi Midtrans
     */
    public function getTransactionStatus(string $orderId): ?array
    {
        return $this->checkStatus($orderId);
    }

    /**
     * Batalkan transaksi di sisi server Midtrans via POST /v2/{orderId}/cancel.
     * Jika Midtrans mengembalikan 412 (tidak dapat dimodifikasi, misalnya sudah settlement/capture),
     * periksa status aktual transaksi agar sistem tidak membatalkan transaksi yang sudah dibayar pelanggan.
     */
    public function cancelTransaction(string $orderId): array
    {
        if (empty($this->serverKey) || str_starts_with($orderId, 'DEMO-')) {
            return [
                'cancelled' => true,
                'already_paid' => false,
                'status_code' => '200',
                'transaction_status' => 'cancel',
                'transaction_id' => null,
                'payment_type' => null,
                'fraud_status' => null,
                'raw' => null,
                'skipped' => true,
            ];
        }

        $url = "{$this->getApiBaseUrl()}/{$orderId}/cancel";

        try {
            $response = Http::withBasicAuth($this->serverKey, '')
                ->timeout(5)
                ->post($url);

            $body = $response->json();
            if (!is_array($body)) {
                $body = [];
            }

            $httpStatus = $response->status();
            $midtransStatusCode = (string) ($body['status_code'] ?? $httpStatus);
            $txStatus = $body['transaction_status'] ?? null;

            // 1. Berhasil dibatalkan di Midtrans
            if ($midtransStatusCode === '200' && $txStatus === 'cancel') {
                return [
                    'cancelled' => true,
                    'already_paid' => false,
                    'status_code' => '200',
                    'transaction_status' => 'cancel',
                    'transaction_id' => $body['transaction_id'] ?? null,
                    'payment_type' => $body['payment_type'] ?? null,
                    'fraud_status' => $body['fraud_status'] ?? null,
                    'raw' => $body,
                ];
            }

            // 2. Transaksi belum pernah dibuka/diinisiasi di Midtrans (404) -> aman dibatalkan lokal
            if ($httpStatus === 404 || $midtransStatusCode === '404') {
                return [
                    'cancelled' => true,
                    'already_paid' => false,
                    'status_code' => '404',
                    'transaction_status' => 'not_found',
                    'transaction_id' => null,
                    'payment_type' => null,
                    'fraud_status' => null,
                    'raw' => $body,
                ];
            }

            // 3. 412 (tidak dapat diubah: mungkin sudah settlement/capture atau sudah expire/cancel)
            //    atau respon sudah memuat status settlement/capture -> cek status aktual
            if (
                $httpStatus === 412
                || $midtransStatusCode === '412'
                || in_array($txStatus, ['settlement', 'capture'], true)
            ) {
                $statusData = $this->checkStatus($orderId);
                $effective = is_array($statusData) ? $statusData : $body;
                $effectiveStatus = $effective['transaction_status'] ?? $txStatus;
                $fraudStatus = $effective['fraud_status'] ?? null;

                $alreadyPaid = $effectiveStatus === 'settlement'
                    || ($effectiveStatus === 'capture' && ($fraudStatus === 'accept' || $fraudStatus === null));

                return [
                    'cancelled' => !$alreadyPaid && in_array($effectiveStatus, ['cancel', 'expire', 'deny'], true),
                    'already_paid' => $alreadyPaid,
                    'status_code' => $midtransStatusCode,
                    'transaction_status' => $effectiveStatus,
                    'transaction_id' => $effective['transaction_id'] ?? null,
                    'payment_type' => $effective['payment_type'] ?? 'qris',
                    'fraud_status' => $fraudStatus,
                    'raw' => $effective,
                ];
            }

            // 4. Respon tidak terduga -> cek status sebagai pengaman agar tidak membatalkan transaksi yang sudah dibayar
            Log::warning("Midtrans cancelTransaction unexpected response for {$orderId}", [
                'http_status' => $httpStatus,
                'body' => $body,
            ]);

            $statusData = $this->checkStatus($orderId);
            if (is_array($statusData)) {
                $effectiveStatus = $statusData['transaction_status'] ?? null;
                $fraudStatus = $statusData['fraud_status'] ?? null;
                $alreadyPaid = $effectiveStatus === 'settlement'
                    || ($effectiveStatus === 'capture' && ($fraudStatus === 'accept' || $fraudStatus === null));

                return [
                    'cancelled' => !$alreadyPaid && in_array($effectiveStatus, ['cancel', 'expire', 'deny'], true),
                    'already_paid' => $alreadyPaid,
                    'status_code' => (string) ($statusData['status_code'] ?? $midtransStatusCode),
                    'transaction_status' => $effectiveStatus,
                    'transaction_id' => $statusData['transaction_id'] ?? null,
                    'payment_type' => $statusData['payment_type'] ?? 'qris',
                    'fraud_status' => $fraudStatus,
                    'raw' => $statusData,
                ];
            }

            return [
                'cancelled' => false,
                'already_paid' => false,
                'status_code' => $midtransStatusCode,
                'transaction_status' => $txStatus,
                'transaction_id' => $body['transaction_id'] ?? null,
                'payment_type' => $body['payment_type'] ?? null,
                'fraud_status' => $body['fraud_status'] ?? null,
                'raw' => $body,
            ];
        } catch (\Throwable $e) {
            Log::warning("Midtrans cancelTransaction network/timeout notice for {$orderId}: " . $e->getMessage());

            return [
                'cancelled' => false,
                'already_paid' => false,
                'status_code' => '0',
                'transaction_status' => null,
                'transaction_id' => null,
                'payment_type' => null,
                'fraud_status' => null,
                'error' => $e->getMessage(),
                'raw' => null,
            ];
        }
    }
}
