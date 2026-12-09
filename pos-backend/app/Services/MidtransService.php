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

        // Fallback ke master developer setting global (store_id IS NULL) atau config('midtrans.*')
        // JANGAN pernah mengambil credential milik store lain (misalnya store_id = 1).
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
        $this->forStore($sale->store_id);

        $orderId = 'POS-' . $sale->id . '-' . time();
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
                'name' => 'Diskon Voucher (' . ($sale->voucher_code ?: 'Promo') . ')',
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
            
            // Jika dalam mode testing / sandbox / dummy key, berikan fallback token demo agar kasir tetap bisa melihat UI QRIS
            if (!$this->isProduction || str_contains($this->serverKey, 'TEST') || empty($this->serverKey) || str_contains($this->serverKey, 'SB-Mid-server')) {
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
     * Check transaction status directly from Midtrans API
     */
    public function checkStatus(string $orderId): ?array
    {
        if (empty($this->serverKey) || str_starts_with($orderId, 'DEMO-')) {
            return null;
        }

        $url = "{$this->getApiBaseUrl()}/{$orderId}/status";
        try {
            $response = Http::withBasicAuth($this->serverKey, '')
                ->timeout(4)
                ->get($url);

            if ($response->successful()) {
                return $response->json();
            }
        } catch (\Throwable $e) {
            Log::warning("Midtrans checkStatus network/timeout notice: " . $e->getMessage());
        }

        return null;
    }
}
