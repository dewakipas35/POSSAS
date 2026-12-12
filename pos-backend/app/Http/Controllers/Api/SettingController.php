<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateSettingRequest;
use App\Models\Material;
use App\Models\Product;
use App\Models\Sale;
use App\Models\Setting;
use App\Models\Store;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use OpenApi\Annotations as OA;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class SettingController extends Controller
{
    /**
     * Strict allowlist key pengaturan toko yang boleh ditulis oleh Superadmin.
     * Key sistem platform (platform_fee_*, midtrans_mdr_percent, app_name, app_logo, dll.)
     * TIDAK pernah boleh ditulis oleh non-Developer.
     */
    public const WRITABLE_STORE_SETTING_KEYS = [
        'store_name',
        'store_address',
        'store_logo',
        'tax_rate_percent',
        'ppn_percentage',
        'receipt_footer',
        'payout_bank_name',
        'payout_account_number',
        'payout_account_holder',
        'payout_account_name',
        'midtrans_server_key',
        'midtrans_client_key',
        'midtrans_is_production',
        'midtrans_merchant_id',
        'clear_custom_midtrans_keys',
    ];

    /**
     * @OA\Get(
     * path="/api/v1/settings",
     * summary="Get all system settings",
     * tags={"Settings"},
     * security={{"bearerAuth":{}}},
     * @OA\Response(response=200, description="Successful operation")
     * )
     */
    /**
     * Mengambil semua setting dalam format key-value.
     */
    public function index(Request $request)
    {
        $user = $request->user() ?: auth('sanctum')->user();
        $store = $user?->store;

        if ($store) {
            $storeAllowlist = [
                'store_code',
                'store_name',
                'store_address',
                'store_logo',
                'tax_rate_percent',
                'ppn_percentage',
                'receipt_footer',
                'payout_bank_name',
                'payout_account_number',
                'payout_account_holder',
            ];

            // Ambil setting khusus toko aktif sesuai allowlist aman
            $storeSettings = Setting::withoutGlobalScopes()
                ->where('store_id', $store->id)
                ->whereIn('key', $storeAllowlist)
                ->pluck('value', 'key')
                ->toArray();

            // Ambil branding global (store_id IS NULL) sesuai allowlist aman
            $globalSettings = Setting::withoutGlobalScopes()
                ->whereNull('store_id')
                ->whereIn('key', ['app_name', 'app_logo'])
                ->pluck('value', 'key')
                ->toArray();

            $settings = array_merge($globalSettings, $storeSettings);

            $settings['store_code'] = $store->code;
            $settings['store_name'] = $store->name;
            if (!empty($store->address)) {
                $settings['store_address'] = $store->address;
            }
            if (!empty($store->logo)) {
                $settings['store_logo'] = $store->logo;
            }
            $settings['payout_bank_name'] = $store->payout_bank_name ?: ($settings['payout_bank_name'] ?? '');
            $settings['payout_account_number'] = $store->payout_account_number ?: ($settings['payout_account_number'] ?? '');
            $settings['payout_account_holder'] = $store->payout_account_holder ?: ($settings['payout_account_holder'] ?? '');
            if (!empty($store->receipt_footer)) {
                $settings['receipt_footer'] = $store->receipt_footer;
            }
            if ($store->tax_rate_percent !== null) {
                $settings['tax_rate_percent'] = (string) $store->tax_rate_percent;
                $settings['ppn_percentage'] = (string) $store->tax_rate_percent;
            }

            // Kembalikan metadata non-rahasia status Midtrans mandiri toko tanpa membocorkan server/client key
            $midtransMeta = Setting::withoutGlobalScopes()
                ->where('store_id', $store->id)
                ->whereIn('key', [
                    'midtrans_server_key',
                    'midtrans_client_key',
                    'midtrans_is_production',
                    'midtrans_merchant_id',
                ])
                ->pluck('value', 'key');

            $settings['has_custom_midtrans_key'] = trim((string) ($midtransMeta['midtrans_server_key'] ?? '')) !== '';
            $settings['has_custom_midtrans_client_key'] = trim((string) ($midtransMeta['midtrans_client_key'] ?? '')) !== '';
            $settings['midtrans_is_production'] = filter_var($midtransMeta['midtrans_is_production'] ?? false, FILTER_VALIDATE_BOOLEAN);
            $settings['midtrans_merchant_id'] = (string) ($midtransMeta['midtrans_merchant_id'] ?? '');
        } else {
            // Guest / belum login: HANYA kembalikan branding publik dari global setting (store_id IS NULL)
            $settings = Setting::withoutGlobalScopes()
                ->whereNull('store_id')
                ->whereIn('key', ['app_name', 'app_logo', 'store_name'])
                ->pluck('value', 'key')
                ->toArray();

            if (empty($settings['store_name']) || $settings['store_name'] === 'RUMAH') {
                $settings['store_name'] = $settings['app_name'] ?? 'POS Kasir Pintar';
            }
        }

        return response()->json($settings);
    }

    /**
     * Menyimpan atau memperbarui beberapa setting sekaligus.
     */
    /**
     * @OA\Post(
     * path="/api/v1/settings",
     * summary="Update system settings",
     * tags={"Settings"},
     * security={{"bearerAuth":{}}},
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(
     * required={"settings"},
     * @OA\Property(
     * property="settings",
     * type="object",
     * example={"store_name": "Toko Sejahtera Makmur", "tax_rate_percent": 11}
     * )
     * )
     * ),
     * @OA\Response(response=200, description="Settings updated successfully")
     * )
     */
    public function update(UpdateSettingRequest $request)
    {
        $settings = $request->input('settings') ?: ($request->has('settings') ? $request->validated('settings') : []);

        if (!is_array($settings)) {
            return response()->json(['message' => 'Format settings tidak valid.'], 422);
        }

        $user = $request->user() ?: auth('sanctum')->user();
        $store = $user?->store;
        $storeId = $store?->id;

        // Normalisasi format setting ke key => value
        $normalizedSettings = [];
        foreach ($settings as $key => $value) {
            if (is_array($value) && isset($value['key'])) {
                $normalizedSettings[$value['key']] = $value['value'] ?? '';
            } else {
                $normalizedSettings[$key] = $value ?? '';
            }
        }

        if (array_key_exists('store_logo', $normalizedSettings)) {
            $normalizedSettings['store_logo'] = trim((string) $normalizedSettings['store_logo']);
        }

        // Strict allowlist untuk non-Developer: abaikan seluruh key sistem platform / key tak dikenal
        $isDeveloper = $user && $user->hasRole('Developer');
        if (!$isDeveloper) {
            $normalizedSettings = array_intersect_key(
                $normalizedSettings,
                array_flip(self::WRITABLE_STORE_SETTING_KEYS)
            );
        }

        // Tangani penghapusan eksplisit kredensial Midtrans mandiri toko (kembali ke Gateway Platform)
        $clearCustomMidtrans = filter_var(
            $normalizedSettings['clear_custom_midtrans_keys'] ?? $request->input('clear_custom_midtrans_keys', false),
            FILTER_VALIDATE_BOOLEAN
        );
        unset($normalizedSettings['clear_custom_midtrans_keys']);

        if ($clearCustomMidtrans && $storeId) {
            Setting::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->whereIn('key', [
                    'midtrans_server_key',
                    'midtrans_client_key',
                    'midtrans_is_production',
                    'midtrans_merchant_id',
                ])
                ->delete();

            unset(
                $normalizedSettings['midtrans_server_key'],
                $normalizedSettings['midtrans_client_key'],
                $normalizedSettings['midtrans_is_production'],
                $normalizedSettings['midtrans_merchant_id']
            );
        } else {
            // Jangan pernah menimpa / menghapus kredensial Midtrans yang sudah tersimpan dengan string kosong saat simpan pengaturan umum
            foreach (['midtrans_server_key', 'midtrans_client_key'] as $secretKey) {
                if (array_key_exists($secretKey, $normalizedSettings) && trim((string) $normalizedSettings[$secretKey]) === '') {
                    unset($normalizedSettings[$secretKey]);
                }
            }
        }

        // Simpan setiap setting ke tabel settings
        foreach ($normalizedSettings as $key => $val) {
            $storedValue = is_bool($val) ? ($val ? 'true' : 'false') : (string) $val;
            Setting::withoutGlobalScopes()->updateOrCreate(
                [
                    'store_id' => $storeId,
                    'key' => $key,
                ],
                [
                    'value' => $storedValue,
                ]
            );
        }

        // Sinkronkan ke tabel stores jika user terikat ke toko
        if ($store) {
            if (isset($normalizedSettings['store_name']) && !empty($normalizedSettings['store_name'])) {
                $store->name = $normalizedSettings['store_name'];
            }
            if (isset($normalizedSettings['store_address'])) {
                $store->address = $normalizedSettings['store_address'];
            }
            if (isset($normalizedSettings['store_logo'])) {
                $store->logo = $normalizedSettings['store_logo'];
            }
            if (isset($normalizedSettings['payout_bank_name'])) {
                $store->payout_bank_name = $normalizedSettings['payout_bank_name'];
            }
            if (isset($normalizedSettings['payout_account_number'])) {
                $store->payout_account_number = $normalizedSettings['payout_account_number'];
            }
            if (isset($normalizedSettings['payout_account_holder'])) {
                $store->payout_account_holder = $normalizedSettings['payout_account_holder'];
            } elseif (isset($normalizedSettings['payout_account_name'])) {
                $store->payout_account_holder = $normalizedSettings['payout_account_name'];
            }
            if (array_key_exists('tax_rate_percent', $normalizedSettings) && $normalizedSettings['tax_rate_percent'] !== '') {
                $store->tax_rate_percent = (float) $normalizedSettings['tax_rate_percent'];
            } elseif (array_key_exists('ppn_percentage', $normalizedSettings) && $normalizedSettings['ppn_percentage'] !== '') {
                $store->tax_rate_percent = (float) $normalizedSettings['ppn_percentage'];
            }
            if (isset($normalizedSettings['receipt_footer'])) {
                $store->receipt_footer = $normalizedSettings['receipt_footer'];
            }
            $store->save();
        }

        if ($storeId) {
            Cache::forget("store_{$storeId}_settings");
            Cache::forget("store.{$storeId}.settings");
        }
        if ($isDeveloper) {
            Cache::forget('system.settings');
        }

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_SETTINGS_UPDATED,
            'settings',
            'updated',
            $storeId
        );

        return response()->json([
            'message' => 'Pengaturan & rekening pencairan toko berhasil diperbarui.',
            'store' => $store ? [
                'id' => $store->id,
                'name' => $store->name,
                'payout_bank_name' => $store->payout_bank_name,
                'payout_account_number' => $store->payout_account_number,
                'payout_account_holder' => $store->payout_account_holder,
            ] : null,
        ]);
    }

    /**
     * Reset data toko (Hanya Transaksi atau Reset Semua Data Toko)
     */
    public function resetStoreData(Request $request)
    {
        $user = $request->user() ?: auth('sanctum')->user();
        $store = $user?->store;

        if (!$store) {
            return response()->json(['message' => 'Toko tidak ditemukan.'], 404);
        }

        if (!$user->hasRole('Superadmin')) {
            return response()->json(['message' => 'Hanya Superadmin (pemilik toko) yang memiliki izin untuk mereset data toko.'], 403);
        }

        $validated = $request->validate([
            'mode' => 'nullable|string|in:all_data,transactions_only',
            'current_password' => 'required|string',
        ], [
            'current_password.required' => 'Password saat ini wajib diisi untuk mengonfirmasi reset data toko.',
        ]);

        if (!Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Password saat ini tidak sesuai.',
                'errors' => [
                    'current_password' => ['Password saat ini tidak sesuai.'],
                ],
            ], 422);
        }

        $mode = $validated['mode'] ?? 'all_data';
        $storeId = $store->id;
        $blockedByActivePayout = false;

        DB::transaction(function () use ($storeId, $mode, &$blockedByActivePayout) {
            // Kunci baris store di dalam transaksi (selaras dengan PayoutController::requestPayout)
            // agar pengecekan hasActivePayouts tidak race dengan pengajuan payout yang dibuat bersamaan.
            Store::where('id', $storeId)->lockForUpdate()->firstOrFail();

            // Blokir reset apabila masih ada payout aktif agar tidak merusak rekonsiliasi pencairan dana
            $hasActivePayouts = DB::table('payout_requests')
                ->where('store_id', $storeId)
                ->whereIn('status', ['pending', 'processing', 'needs_reconciliation'])
                ->exists();

            if ($hasActivePayouts) {
                $blockedByActivePayout = true;
                return;
            }

            // 1. Ambil ID relasi untuk toko ini
            $saleIds = DB::table('sales')->where('store_id', $storeId)->pluck('id');
            $saleReturnIds = DB::table('sale_returns')->where('store_id', $storeId)->pluck('id');
            $poIds = DB::table('purchase_orders')->where('store_id', $storeId)->pluck('id');
            $prIds = DB::table('purchase_returns')->where('store_id', $storeId)->pluck('id');
            $productionIds = DB::table('productions')->where('store_id', $storeId)->pluck('id');
            $planningIds = DB::table('product_plannings')->where('store_id', $storeId)->pluck('id');
            $productIds = DB::table('products')->where('store_id', $storeId)->pluck('id');
            $materialIds = DB::table('materials')->where('store_id', $storeId)->pluck('id');
            $storeUserIds = DB::table('users')->where('store_id', $storeId)->pluck('id');

            // 2. Hapus detail tabel transaksi
            if ($saleIds->isNotEmpty()) {
                DB::table('sale_details')->whereIn('sale_id', $saleIds)->delete();
                if (Schema::hasTable('activity_log')) {
                    DB::table('activity_log')
                        ->where('subject_type', Sale::class)
                        ->whereIn('subject_id', $saleIds)
                        ->delete();
                }
            }

            if ($saleReturnIds->isNotEmpty()) {
                DB::table('sale_return_details')->whereIn('sale_return_id', $saleReturnIds)->delete();
            }

            if ($poIds->isNotEmpty()) {
                DB::table('purchase_order_details')->whereIn('purchase_order_id', $poIds)->delete();
            }

            if ($prIds->isNotEmpty()) {
                DB::table('purchase_return_details')->whereIn('purchase_return_id', $prIds)->delete();
            }

            if ($productionIds->isNotEmpty()) {
                DB::table('production_materials')->whereIn('production_id', $productionIds)->delete();
            }

            if ($planningIds->isNotEmpty()) {
                DB::table('product_planning_details')->whereIn('product_planning_id', $planningIds)->delete();
            }

            // 3. Hapus data operasional dan transaksi utama
            DB::table('sale_returns')->where('store_id', $storeId)->delete();
            DB::table('sales')->where('store_id', $storeId)->delete();
            DB::table('purchase_returns')->where('store_id', $storeId)->delete();
            DB::table('purchase_orders')->where('store_id', $storeId)->delete();
            DB::table('productions')->where('store_id', $storeId)->delete();
            DB::table('product_plannings')->where('store_id', $storeId)->delete();
            // Hapus expenses sebelum cashier_sessions agar FK expenses.cashier_session_id tidak dilanggar
            DB::table('expenses')->where('store_id', $storeId)->delete();
            DB::table('cashier_sessions')->where('store_id', $storeId)->delete();
            // payout_requests tetap dipertahankan demi jejak audit keuangan platform,
            // tetapi payout terminal sebelum reset diarsipkan (archived_at) agar tidak mengunci saldo QRIS pasca-reset.
            if (Schema::hasColumn('payout_requests', 'archived_at')) {
                DB::table('payout_requests')
                    ->where('store_id', $storeId)
                    ->whereIn('status', ['completed', 'rejected'])
                    ->whereNull('archived_at')
                    ->update(['archived_at' => now()]);
            }
            DB::table('capital_deposits')->where('store_id', $storeId)->delete();
            DB::table('journal_entries')->where('store_id', $storeId)->delete();
            DB::table('stock_adjustments')->where('store_id', $storeId)->delete();

            // Bersihkan riwayat mutasi stok (StockMovement)
            DB::table('stock_movements')
                ->where('store_id', $storeId)
                ->orWhere(function ($q) use ($productIds, $materialIds) {
                    if ($productIds->isNotEmpty()) {
                        $q->where(function ($sq) use ($productIds) {
                            $sq->where('stockable_type', Product::class)
                               ->whereIn('stockable_id', $productIds);
                        });
                    }
                    if ($materialIds->isNotEmpty()) {
                        $q->orWhere(function ($sq) use ($materialIds) {
                            $sq->where('stockable_type', Material::class)
                               ->whereIn('stockable_id', $materialIds);
                        });
                    }
                })
                ->delete();

            // 4. Penanganan Master Data sesuai mode
            if ($mode === 'all_data') {
                // Hapus seluruh produk, bahan, kategori, supplier, voucher
                DB::table('products')->where('store_id', $storeId)->delete();
                DB::table('materials')->where('store_id', $storeId)->delete();
                DB::table('categories')->where('store_id', $storeId)->delete();
                DB::table('expense_categories')->where('store_id', $storeId)->delete();
                DB::table('suppliers')->where('store_id', $storeId)->delete();
                DB::table('vouchers')->where('store_id', $storeId)->delete();

                // Hapus akun kustom (non-sistem) jika ada
                if (Schema::hasColumn('accounts', 'is_system')) {
                    DB::table('accounts')->where('store_id', $storeId)->where('is_system', 0)->delete();
                }
            } else {
                // Mode transaksi saja: kembalikan stok semua produk & bahan ke 0
                DB::table('products')->where('store_id', $storeId)->update(['stock' => 0]);
                DB::table('materials')->where('store_id', $storeId)->update(['stock' => 0]);
            }
        });

        if ($blockedByActivePayout) {
            return response()->json([
                'message' => 'Data toko tidak dapat di-reset karena masih terdapat pengajuan pencairan dana (payout) yang sedang aktif. Harap selesaikan proses pencairan dana terlebih dahulu.',
            ], 422);
        }

        // Hanya bersihkan cache milik toko ini — JANGAN panggil Cache::flush() global
        Cache::forget("store_{$storeId}_settings");
        Cache::forget("store.{$storeId}.settings");
        Cache::forget("store_{$storeId}_dashboard");

        StoreBroadcaster::dispatchMany($storeId, [
            [StoreBroadcaster::EVENT_DATA_UPDATED, 'all', 'reset', $storeId],
            [StoreBroadcaster::EVENT_SETTINGS_UPDATED, 'settings', 'reset', $storeId],
        ]);

        return response()->json([
            'status' => 'success',
            'message' => $mode === 'all_data' 
                ? 'Semua data toko (riwayat transaksi, produk, dan katalog) berhasil di-reset total.' 
                : 'Seluruh riwayat transaksi dan pembukuan berhasil di-reset bersih. Master produk & katalog Anda tetap aman.',
            'mode' => $mode
        ]);
    }
}
