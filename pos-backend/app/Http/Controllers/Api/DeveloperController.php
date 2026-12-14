<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Sale;
use App\Models\Setting;
use App\Models\Store;
use App\Models\User;
use App\Support\PasswordPolicy;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class DeveloperController extends Controller
{
    /**
     * Ambil pengaturan Master Gateway & Platform Developer
     */
    public function getSettings()
    {
        $settings = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->whereIn('key', [
                'app_name',
                'app_logo',
                'midtrans_server_key',
                'midtrans_client_key',
                'midtrans_is_production',
                'midtrans_merchant_id',
                'platform_fee_percent',
                'midtrans_mdr_percent',
                'platform_fee_fixed',
                'platform_min_payout',
                'platform_payout_fee',
            ])
            ->pluck('value', 'key');

        return response()->json([
            'app_name' => $settings['app_name'] ?? 'POS Kasir Pintar',
            'app_logo' => $settings['app_logo'] ?? '',
            'midtrans_server_key' => $settings['midtrans_server_key'] ?? config('midtrans.server_key', ''),
            'midtrans_client_key' => $settings['midtrans_client_key'] ?? config('midtrans.client_key', ''),
            'midtrans_is_production' => filter_var($settings['midtrans_is_production'] ?? config('midtrans.is_production', false), FILTER_VALIDATE_BOOLEAN),
            'midtrans_merchant_id' => $settings['midtrans_merchant_id'] ?? config('midtrans.merchant_id', ''),
            'platform_fee_percent' => (float) ($settings['platform_fee_percent'] ?? 0.3),
            'midtrans_mdr_percent' => (float) ($settings['midtrans_mdr_percent'] ?? 0.7),
            'platform_fee_fixed' => (float) ($settings['platform_fee_fixed'] ?? 0),
            'platform_min_payout' => (float) ($settings['platform_min_payout'] ?? 50000),
            'platform_payout_fee' => (float) ($settings['platform_payout_fee'] ?? 2500),
        ]);
    }

    /**
     * Update pengaturan Master Gateway & Platform Developer
     */
    public function updateSettings(Request $request)
    {
        $validated = $request->validate([
            'app_name' => 'nullable|string|max:100',
            'app_logo' => [
                'bail',
                'nullable',
                'string',
                'max:524288',
                function ($attribute, $value, $fail) {
                    if (!is_string($value) || trim($value) === '') {
                        return;
                    }

                    $trimmed = trim($value);
                    $isHttpUrl = (bool) preg_match('/^https?:\/\//i', $trimmed)
                        && filter_var($trimmed, FILTER_VALIDATE_URL) !== false;
                    $isStoragePath = (bool) preg_match('/^\/storage\/[A-Za-z0-9._\/-]+$/', $trimmed)
                        && !str_contains($trimmed, '..');
                    $isSafeRasterDataUri = (bool) preg_match(
                        '/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+\/=]+$/i',
                        $trimmed
                    );

                    if (!$isHttpUrl && !$isStoragePath && !$isSafeRasterDataUri) {
                        $fail('Format logo aplikasi tidak valid. Gunakan URL http(s), path /storage/..., atau gambar base64 (PNG, JPG, GIF, WEBP).');
                    }
                },
            ],
            'midtrans_server_key' => 'nullable|string|max:255',
            'midtrans_client_key' => 'nullable|string|max:255',
            'midtrans_is_production' => 'nullable|boolean',
            'midtrans_merchant_id' => 'nullable|string|max:255',
            'platform_fee_percent' => 'nullable|numeric|min:0|max:10',
            'midtrans_mdr_percent' => 'nullable|numeric|min:0|max:10',
            'platform_fee_fixed' => 'nullable|numeric|min:0|max:999999999',
            'platform_min_payout' => 'nullable|numeric|min:0|max:999999999',
            'platform_payout_fee' => 'nullable|numeric|min:0|max:999999999',
        ]);

        if (array_key_exists('platform_min_payout', $validated) || array_key_exists('platform_payout_fee', $validated)) {
            $existingPayoutSettings = Setting::withoutGlobalScopes()
                ->whereNull('store_id')
                ->whereIn('key', ['platform_min_payout', 'platform_payout_fee'])
                ->pluck('value', 'key');

            $effectiveMinPayout = array_key_exists('platform_min_payout', $validated) && $validated['platform_min_payout'] !== null
                ? (float) $validated['platform_min_payout']
                : (float) ($existingPayoutSettings['platform_min_payout'] ?? 50000);

            $effectivePayoutFee = array_key_exists('platform_payout_fee', $validated) && $validated['platform_payout_fee'] !== null
                ? (float) $validated['platform_payout_fee']
                : (float) ($existingPayoutSettings['platform_payout_fee'] ?? 2500);

            if ($effectiveMinPayout > 0 && $effectivePayoutFee >= $effectiveMinPayout) {
                return response()->json([
                    'message' => 'Biaya admin pencairan harus lebih kecil dari batas minimal pencairan.',
                    'errors' => [
                        'platform_payout_fee' => ['Biaya admin pencairan harus lebih kecil dari batas minimal pencairan.'],
                    ],
                ], 422);
            }
        }

        $clearableKeys = ['app_logo', 'midtrans_merchant_id', 'midtrans_server_key', 'midtrans_client_key'];

        DB::transaction(function () use ($validated, $clearableKeys) {
            foreach ($validated as $key => $value) {
                if ($value !== null) {
                    $storedValue = is_bool($value)
                        ? ($value ? 'true' : 'false')
                        : ($key === 'app_logo' ? trim((string) $value) : (string) $value);
                    Setting::withoutGlobalScopes()->updateOrCreate(
                        ['store_id' => null, 'key' => $key],
                        ['value' => $storedValue]
                    );
                } elseif (array_key_exists($key, $validated) && in_array($key, $clearableKeys, true)) {
                    Setting::withoutGlobalScopes()->updateOrCreate(
                        ['store_id' => null, 'key' => $key],
                        ['value' => '']
                    );
                }
            }
        });

        Cache::forget('system.settings');

        return response()->json(['message' => 'Pengaturan Master Developer berhasil disimpan.']);
    }

    /**
     * Ambil statistik transaksi global seluruh platform POS
     */
    public function getPlatformStats()
    {
        $totalStores = Store::count();
        $totalCashiers = User::role('Kasir')->count();

        // Cari transaksi QRIS / Midtrans menggunakan penanda eksplisit (midtrans_transaction_id non-kosong atau is_gateway = true)
        $qrisSalesQuery = Sale::withoutGlobalScopes()
            ->whereIn('payment_status', ['paid', 'completed'])
            ->where(function ($q) {
                $q->where(function ($sub) {
                    $sub->whereNotNull('midtrans_transaction_id')
                        ->where('midtrans_transaction_id', '!=', '');
                })->orWhereHas('paymentMethod', function ($sq) {
                    $sq->withoutGlobalScopes()->where('is_gateway', true);
                });
            });

        $totalQrisTransactions = (clone $qrisSalesQuery)->count();
        $totalQrisGrossVolume = (float) ((clone $qrisSalesQuery)->sum('final_amount') ?? 0);
        $totalQrisGatewayRefunds = (float) ((clone $qrisSalesQuery)->sum('gateway_refunded_amount') ?? 0);
        $totalQrisReturns = (float) (DB::table('sale_returns')
            ->join('sales', 'sale_returns.sale_id', '=', 'sales.id')
            ->leftJoin('payment_methods', 'sales.payment_method_id', '=', 'payment_methods.id')
            ->whereIn('sales.payment_status', ['paid', 'completed'])
            ->where(function ($q) {
                $q->where(function ($sub) {
                    $sub->whereNotNull('sales.midtrans_transaction_id')
                        ->where('sales.midtrans_transaction_id', '!=', '');
                })->orWhere('payment_methods.is_gateway', true);
            })
            ->sum('sale_returns.total_refund_amount') ?? 0) + $totalQrisGatewayRefunds;
        $totalQrisVolume = max(0.0, round($totalQrisGrossVolume - $totalQrisReturns, 2));

        // Hitung pendapatan platform dari snapshot platform_fee_amount KHUSUS transaksi gateway platform_developer
        // (bukan store_custom), termasuk transaksi settled yang di-refund penuh/chargeback karena MDR & platform fee tetap menjadi hak platform.
        $feeCalculator = app(\App\Services\PlatformFeeCalculator::class);
        $feeSettings = $feeCalculator->getSettings();
        $feePercent = (float) $feeSettings['platform_fee_percent'];

        $platformCommissionQuery = Sale::withoutGlobalScopes()
            ->where(function ($q) {
                $q->whereNull('gateway_type')
                  ->orWhere('gateway_type', 'platform_developer');
            })
            ->where(function ($q) {
                $q->where(function ($sub) {
                    $sub->whereNotNull('midtrans_transaction_id')
                        ->where('midtrans_transaction_id', '!=', '');
                })->orWhereHas('paymentMethod', function ($sq) {
                    $sq->withoutGlobalScopes()->where('is_gateway', true);
                });
            })
            ->where(function ($q) {
                $q->whereIn('payment_status', ['paid', 'completed'])
                  ->orWhere(function ($rq) {
                      $rq->whereIn('payment_status', ['refunded', 'chargeback'])
                         ->where(function ($settled) {
                             $settled->where('platform_fee_amount', '>', 0)
                                 ->orWhereHas('journalEntries', fn($jq) => $jq->withoutGlobalScopes());
                         });
                  });
            });

        $snapshottedCommission = (float) ((clone $platformCommissionQuery)
            ->whereNotNull('platform_fee_amount')
            ->sum('platform_fee_amount') ?? 0);

        $legacyCommission = 0.0;
        (clone $platformCommissionQuery)
            ->whereNull('platform_fee_amount')
            ->select(['id', 'final_amount', 'gateway_type'])
            ->chunkById(500, function ($sales) use (&$legacyCommission, $feeCalculator, $feeSettings) {
                foreach ($sales as $sale) {
                    $calc = $feeCalculator->calculate((float) $sale->final_amount, $sale->gateway_type ?? 'platform_developer', $feeSettings);
                    $legacyCommission += (float) $calc['platform_fee_amount'];
                }
            });

        $totalQrisCommission = round($snapshottedCommission + $legacyCommission, 2);

        $totalPayoutAdminFees = (float) \App\Models\PayoutRequest::withoutGlobalScopes()
            ->where('status', 'completed')
            ->sum('fee_amount');

        $totalPlatformRevenue = round($totalQrisCommission + $totalPayoutAdminFees, 2);

        $recentQrisSales = (clone $qrisSalesQuery)
            ->with(['user:id,name', 'paymentMethod:id,name'])
            ->latest()
            ->limit(10)
            ->get();

        return response()->json([
            'total_stores' => $totalStores,
            'total_cashiers' => $totalCashiers,
            'total_qris_transactions' => $totalQrisTransactions,
            'total_qris_volume' => $totalQrisVolume,
            'fee_percent' => $feePercent,
            'total_qris_commission' => $totalQrisCommission,
            'total_payout_admin_fees' => $totalPayoutAdminFees,
            'total_platform_revenue' => $totalPlatformRevenue,
            'recent_qris_sales' => $recentQrisSales,
        ]);
    }

    /**
     * Ambil daftar seluruh toko & merchant yang terdaftar di platform
     */
    public function getStores()
    {
        $stores = \App\Models\Store::with(['users' => fn($q) => $q->role('Superadmin')])->latest()->get();
        $storeIds = $stores->pluck('id')->all();

        // Pre-agregasi seluruh metrik toko dalam 4 query GROUP BY (menghilangkan 5*N N+1 queries)
        $salesStats = empty($storeIds)
            ? collect()
            : DB::table('sales')
                ->whereIn('store_id', $storeIds)
                ->whereIn('payment_status', ['paid', 'completed'])
                ->selectRaw('store_id, COUNT(*) as sales_count, COALESCE(SUM(final_amount), 0) as gross_volume, COALESCE(SUM(COALESCE(gateway_refunded_amount, 0)), 0) as gateway_refunds')
                ->groupBy('store_id')
                ->get()
                ->keyBy('store_id');

        $returnsByStore = empty($storeIds)
            ? collect()
            : DB::table('sale_returns')
                ->join('sales', 'sale_returns.sale_id', '=', 'sales.id')
                ->whereIn('sales.store_id', $storeIds)
                ->whereIn('sales.payment_status', ['paid', 'completed'])
                ->selectRaw('sales.store_id, COALESCE(SUM(sale_returns.total_refund_amount), 0) as total_returns')
                ->groupBy('sales.store_id')
                ->pluck('total_returns', 'store_id');

        $qrisGrossByStore = empty($storeIds)
            ? collect()
            : DB::table('sales')
                ->leftJoin('payment_methods', 'sales.payment_method_id', '=', 'payment_methods.id')
                ->whereIn('sales.store_id', $storeIds)
                ->whereIn('sales.payment_status', ['paid', 'completed'])
                ->where(function ($q) {
                    $q->where(function ($sub) {
                        $sub->whereNotNull('sales.midtrans_transaction_id')
                            ->where('sales.midtrans_transaction_id', '!=', '');
                    })->orWhere('payment_methods.is_gateway', true);
                })
                ->selectRaw('sales.store_id, COALESCE(SUM(sales.final_amount - COALESCE(sales.gateway_refunded_amount, 0)), 0) as qris_net_before_returns')
                ->groupBy('sales.store_id')
                ->pluck('qris_net_before_returns', 'store_id');

        $qrisReturnsByStore = empty($storeIds)
            ? collect()
            : DB::table('sale_returns')
                ->join('sales', 'sale_returns.sale_id', '=', 'sales.id')
                ->leftJoin('payment_methods', 'sales.payment_method_id', '=', 'payment_methods.id')
                ->whereIn('sales.store_id', $storeIds)
                ->whereIn('sales.payment_status', ['paid', 'completed'])
                ->where(function ($q) {
                    $q->where(function ($sub) {
                        $sub->whereNotNull('sales.midtrans_transaction_id')
                            ->where('sales.midtrans_transaction_id', '!=', '');
                    })->orWhere('payment_methods.is_gateway', true);
                })
                ->selectRaw('sales.store_id, COALESCE(SUM(sale_returns.total_refund_amount), 0) as qris_returns')
                ->groupBy('sales.store_id')
                ->pluck('qris_returns', 'store_id');

        $storeList = $stores->map(function ($store) use ($salesStats, $returnsByStore, $qrisGrossByStore, $qrisReturnsByStore) {
            $owner = $store->users->first();
            $stat = $salesStats->get($store->id);
            $salesCount = (int) ($stat->sales_count ?? 0);
            $grossSalesVolume = (float) ($stat->gross_volume ?? 0);
            $gatewayRefunds = (float) ($stat->gateway_refunds ?? 0);
            $manualReturns = (float) ($returnsByStore->get($store->id, 0));
            $totalReturns = round($manualReturns + $gatewayRefunds, 2);
            $netSalesVolume = max(0.0, round($grossSalesVolume - $totalReturns, 2));

            $qrisGrossAfterGatewayRefund = (float) ($qrisGrossByStore->get($store->id, 0));
            $qrisReturns = (float) ($qrisReturnsByStore->get($store->id, 0));
            $netQrisVolume = max(0.0, round($qrisGrossAfterGatewayRefund - $qrisReturns, 2));

            return [
                'id' => $store->id,
                'store_name' => $store->name,
                'code' => $store->code,
                'phone' => $store->phone,
                'store_address' => $store->address ?: '-',
                'store_logo' => $store->logo ?: '',
                'owner_id' => $owner?->id,
                'owner_name' => $owner?->name ?: 'Belum Ada Akun',
                'owner_email' => $owner?->email ?: '-',
                'payout_bank_name' => $store->payout_bank_name ?: '',
                'payout_account_number' => $store->payout_account_number ?: '',
                'payout_account_holder' => $store->payout_account_holder ?: '',
                'status' => $store->status,
                'gateway_status' => 'active',
                'total_sales_count' => $salesCount,
                'total_sales_volume' => $netSalesVolume,
                'gross_sales_volume' => $grossSalesVolume,
                'returns_volume' => $totalReturns,
                'total_qris_volume' => $netQrisVolume,
                'created_at' => $store->created_at?->format('d M Y, H:i'),
            ];
        });

        return response()->json([
            'stores' => $storeList,
            'total_stores' => $stores->count(),
            'total_volume' => $storeList->sum('total_sales_volume'),
        ]);
    }

    /**
     * Tambah Toko / Merchant Baru
     */
    public function storeNewStore(Request $request, \App\Services\StoreInitializerService $initializer)
    {
        $ownerMinPassword = PasswordPolicy::minLengthFor(['Superadmin']);

        $validated = $request->validate([
            'store_name' => 'required|string|max:100',
            'store_address' => 'nullable|string|max:255',
            'owner_name' => 'required|string|max:100',
            'owner_email' => 'required|email|max:255|unique:users,email',
            'password' => ['required', 'string', "min:{$ownerMinPassword}", 'max:128'],
            'payout_bank_name' => [
                'bail',
                'nullable',
                'string',
                'max:50',
                function ($attribute, $value, $fail) {
                    if (!is_string($value) || trim($value) === '') {
                        return;
                    }
                    if (\App\Services\MidtransIrisService::resolveBankCode($value) === null) {
                        $fail('Nama bank pencairan tidak dikenal atau belum didukung oleh Midtrans IRIS.');
                    }
                },
            ],
            'payout_account_number' => ['nullable', 'string', 'min:5', 'max:30', 'regex:/^[0-9]+$/'],
            'payout_account_holder' => 'nullable|string|max:100',
        ]);

        $result = DB::transaction(function () use ($validated, $initializer) {
            $prefix = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', $validated['store_name']), 0, 5)) ?: 'STORE';
            $code = $prefix . random_int(10, 99);
            $attempts = 0;
            while (Store::where('code', $code)->lockForUpdate()->exists()) {
                $attempts++;
                $code = $attempts < 20
                    ? ($prefix . random_int(100, 999))
                    : ($prefix . strtoupper(Str::random(4)));
            }

            $baseSlug = Str::slug($validated['store_name']) ?: 'store';
            $slug = $baseSlug . '-' . time();
            while (Store::where('slug', $slug)->exists()) {
                $slug = $baseSlug . '-' . time() . '-' . strtolower(Str::random(4));
            }

            $store = Store::create([
                'name' => $validated['store_name'],
                'code' => $code,
                'slug' => $slug,
                'address' => $validated['store_address'] ?? null,
                'payout_bank_name' => $validated['payout_bank_name'] ?? null,
                'payout_account_number' => $validated['payout_account_number'] ?? null,
                'payout_account_holder' => $validated['payout_account_holder'] ?? null,
                'status' => 'active',
            ]);

            $initializer->initializeStore($store);

            $user = User::create([
                'store_id' => $store->id,
                'name' => $validated['owner_name'],
                'username' => 'admin',
                'email' => $validated['owner_email'],
                'password' => Hash::make($validated['password']),
            ]);

            $user->assignRole('Superadmin');

            return ['store' => $store, 'user' => $user];
        });

        return response()->json([
            'message' => 'Toko & Akun Pemilik berhasil didaftarkan.',
            'store' => $result['store'],
            'user' => $result['user'],
        ], 201);
    }

    /**
     * Update Data Toko & Rekening Pencairan
     */
    public function updateStore(Request $request, \App\Models\Store $store)
    {
        $owner = $store->users()->role('Superadmin')->first();

        $ownerMinPassword = $owner
            ? PasswordPolicy::minLengthForUser($owner)
            : PasswordPolicy::minLengthFor(['Superadmin']);

        $validated = $request->validate([
            'store_name' => 'nullable|string|max:100',
            'store_address' => 'nullable|string|max:255',
            'owner_name' => 'nullable|string|max:100',
            'owner_email' => [
                'nullable',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($owner?->id),
            ],
            'password' => ['nullable', 'string', "min:{$ownerMinPassword}", 'max:128'],
            'payout_bank_name' => [
                'bail',
                'nullable',
                'string',
                'max:50',
                function ($attribute, $value, $fail) {
                    if (!is_string($value) || trim($value) === '') {
                        return;
                    }
                    if (\App\Services\MidtransIrisService::resolveBankCode($value) === null) {
                        $fail('Nama bank pencairan tidak dikenal atau belum didukung oleh Midtrans IRIS.');
                    }
                },
            ],
            'payout_account_number' => ['nullable', 'string', 'min:5', 'max:30', 'regex:/^[0-9]+$/'],
            'payout_account_holder' => 'nullable|string|max:100',
        ]);

        // Update store & owner user secara atomik, termasuk cabut token Sanctum saat kredensial owner berubah
        DB::transaction(function () use ($store, $owner, $validated) {
            if (array_key_exists('store_name', $validated) && trim((string) ($validated['store_name'] ?? '')) !== '') {
                $store->name = $validated['store_name'];
            }
            if (array_key_exists('store_address', $validated)) {
                $val = trim((string) ($validated['store_address'] ?? ''));
                $store->address = $val !== '' ? $val : null;
            }
            if (array_key_exists('payout_bank_name', $validated)) {
                $val = trim((string) ($validated['payout_bank_name'] ?? ''));
                $store->payout_bank_name = $val !== '' ? $val : null;
            }
            if (array_key_exists('payout_account_number', $validated)) {
                $val = trim((string) ($validated['payout_account_number'] ?? ''));
                $store->payout_account_number = $val !== '' ? $val : null;
            }
            if (array_key_exists('payout_account_holder', $validated)) {
                $val = trim((string) ($validated['payout_account_holder'] ?? ''));
                $store->payout_account_holder = $val !== '' ? $val : null;
            }
            $store->save();

            if ($owner) {
                $oldEmail = trim((string) ($owner->email ?? ''));
                $credentialsChanged = false;

                if (!empty($validated['owner_name'])) $owner->name = $validated['owner_name'];
                if (!empty($validated['owner_email']) && trim((string) $validated['owner_email']) !== $oldEmail) {
                    $owner->email = trim((string) $validated['owner_email']);
                    $credentialsChanged = true;
                }
                if (!empty($validated['password'])) {
                    $owner->password = Hash::make($validated['password']);
                    $credentialsChanged = true;
                }
                $owner->save();

                if ($credentialsChanged) {
                    $owner->tokens()->delete();
                }
            }
        });

        StoreBroadcaster::dispatch(
            $store->id,
            StoreBroadcaster::EVENT_SETTINGS_UPDATED,
            'stores',
            'updated',
            $store->id
        );

        return response()->json(['message' => 'Data Toko berhasil diperbarui.', 'store' => $store]);
    }
}
