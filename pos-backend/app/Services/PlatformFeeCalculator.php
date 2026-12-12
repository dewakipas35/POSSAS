<?php

namespace App\Services;

use App\Models\Sale;
use App\Models\Setting;

class PlatformFeeCalculator
{
    public const DEFAULT_MDR_PERCENT = 0.7;
    public const DEFAULT_PLATFORM_FEE_PERCENT = 0.3;
    public const DEFAULT_PLATFORM_FEE_FIXED = 0.0;
    public const DEFAULT_MIN_PAYOUT = 50000.0;
    public const DEFAULT_PAYOUT_ADMIN_FEE = 2500.0;

    /**
     * Sumber tunggal pengaturan biaya platform global (store_id IS NULL).
     */
    public function getSettings(): array
    {
        $keys = [
            'midtrans_mdr_percent',
            'platform_fee_percent',
            'platform_fee_fixed',
            'platform_min_payout',
            'platform_payout_fee',
        ];

        $settings = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->whereIn('key', $keys)
            ->pluck('value', 'key')
            ->toArray();

        return [
            'midtrans_mdr_percent' => max(0.0, (float) ($settings['midtrans_mdr_percent'] ?? self::DEFAULT_MDR_PERCENT)),
            'platform_fee_percent' => max(0.0, (float) ($settings['platform_fee_percent'] ?? self::DEFAULT_PLATFORM_FEE_PERCENT)),
            'platform_fee_fixed' => max(0.0, (float) ($settings['platform_fee_fixed'] ?? self::DEFAULT_PLATFORM_FEE_FIXED)),
            'platform_min_payout' => max(0.0, (float) ($settings['platform_min_payout'] ?? self::DEFAULT_MIN_PAYOUT)),
            'platform_payout_fee' => max(0.0, (float) ($settings['platform_payout_fee'] ?? self::DEFAULT_PAYOUT_ADMIN_FEE)),
        ];
    }

    /**
     * Hitung biaya MDR & biaya platform untuk suatu nominal penjualan berdasarkan setelan saat ini.
     */
    public function calculate(float $finalAmount, ?string $gatewayType = 'platform_developer', ?array $settings = null): array
    {
        $amount = max(0.0, $finalAmount);

        if ($gatewayType === 'store_custom' || $amount <= 0.0) {
            return [
                'mdr_fee_amount' => 0.0,
                'platform_fee_amount' => 0.0,
                'total_fee_amount' => 0.0,
            ];
        }

        $cfg = $settings ?? $this->getSettings();
        $mdrAmount = round(($amount * $cfg['midtrans_mdr_percent']) / 100, 2);
        $platformAmount = round((($amount * $cfg['platform_fee_percent']) / 100) + $cfg['platform_fee_fixed'], 2);

        // Pastikan total biaya tidak pernah melebihi nominal transaksi
        if (($mdrAmount + $platformAmount) > $amount) {
            $mdrAmount = min($amount, $mdrAmount);
            $platformAmount = max(0.0, round($amount - $mdrAmount, 2));
        }

        return [
            'mdr_fee_amount' => $mdrAmount,
            'platform_fee_amount' => $platformAmount,
            'total_fee_amount' => round($mdrAmount + $platformAmount, 2),
        ];
    }

    /**
     * Ambil snapshot biaya yang sudah tersimpan pada Sale, atau hitung sekali lalu simpan ke Sale.
     */
    public function snapshotForSale(Sale $sale): array
    {
        if ($sale->mdr_fee_amount !== null && $sale->platform_fee_amount !== null) {
            $mdr = (float) $sale->mdr_fee_amount;
            $platform = (float) $sale->platform_fee_amount;
            return [
                'mdr_fee_amount' => $mdr,
                'platform_fee_amount' => $platform,
                'total_fee_amount' => round($mdr + $platform, 2),
            ];
        }

        $calculated = $this->calculate((float) $sale->final_amount, $sale->gateway_type ?? 'platform_developer');

        $sale->mdr_fee_amount = $calculated['mdr_fee_amount'];
        $sale->platform_fee_amount = $calculated['platform_fee_amount'];
        $sale->save();

        return $calculated;
    }
}
