<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\PayoutRequest;
use App\Models\Sale;
use App\Models\Setting;
use App\Models\Store;
use App\Services\MidtransIrisService;
use App\Services\PlatformFeeCalculator;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class PayoutController extends Controller
{
    /**
     * Filter seragam untuk transaksi yang BENAR-BENAR dibayar melalui payment gateway (Midtrans/QRIS).
     * Dilarang keras memakai string matching nama metode pembayaran (LIKE '%QRIS%').
     */
    private function applyGatewaySaleFilter($query)
    {
        return $query
            ->whereNotNull('midtrans_transaction_id')
            ->where('midtrans_transaction_id', '!=', '')
            ->whereHas('paymentMethod', fn ($pm) => $pm->withoutGlobalScopes()->where('is_gateway', true));
    }

    /**
     * Helper terpusat membaca pengaturan platform global (store_id IS NULL) via PlatformFeeCalculator.
     */
    private function getPlatformSettings(): array
    {
        return app(PlatformFeeCalculator::class)->getSettings();
    }

    /**
     * Hitung total biaya MDR & Platform dari snapshot tersimpan pada tabel sales.
     * Untuk transaksi legacy (mdr_fee_amount IS NULL) sebelum backfill dijalankan, hitung dengan tarif saat ini.
     */
    private function computePlatformFees($platformSalesQuery, array $platformSettings): array
    {
        $snapshotted = (clone $platformSalesQuery)
            ->whereNotNull('mdr_fee_amount')
            ->whereNotNull('platform_fee_amount')
            ->selectRaw('COALESCE(SUM(mdr_fee_amount), 0) as sum_mdr, COALESCE(SUM(platform_fee_amount), 0) as sum_platform')
            ->first();

        $mdrTotal = (float) ($snapshotted->sum_mdr ?? 0);
        $platformTotal = (float) ($snapshotted->sum_platform ?? 0);

        $legacySales = (clone $platformSalesQuery)
            ->where(function ($q) {
                $q->whereNull('mdr_fee_amount')
                  ->orWhereNull('platform_fee_amount');
            })
            ->get(['final_amount', 'gateway_type']);

        if ($legacySales->isNotEmpty()) {
            $calculator = app(PlatformFeeCalculator::class);
            foreach ($legacySales as $legacySale) {
                $calc = $calculator->calculate(
                    (float) $legacySale->final_amount,
                    $legacySale->gateway_type ?? 'platform_developer',
                    $platformSettings
                );
                $mdrTotal += $calc['mdr_fee_amount'];
                $platformTotal += $calc['platform_fee_amount'];
            }
        }

        return [
            'mdr_fee_total' => round($mdrTotal, 2),
            'platform_fee_total' => round($platformTotal, 2),
        ];
    }

    /**
     * Query transaksi platform yang dikenakan biaya MDR & Platform Fee:
     * - Transaksi aktif ('completed', 'paid'), PLUS
     * - Transaksi 'refunded' / 'chargeback' yang sebelumnya benar-benar sempat settled
     *   (memiliki jurnal penjualan asli atau snapshot biaya > 0), sesuai kebijakan bisnis bahwa
     *   biaya MDR & fee transaksi yang sudah terpotong di Midtrans tetap ditanggung oleh toko (bukan developer),
     *   sehingga Saldo Payout 100% sinkron dengan saldo Bank 1102 & Biaya 5102 di Buku Besar toko.
     */
    private function buildPlatformFeeSalesQuery(int $storeId)
    {
        return $this->applyGatewaySaleFilter(
            Sale::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where(function ($q) {
                    $q->whereNull('gateway_type')
                      ->orWhere('gateway_type', 'platform_developer');
                })
                ->where(function ($q) {
                    $q->whereIn('payment_status', ['completed', 'paid'])
                      ->orWhere(function ($rq) {
                          $rq->whereIn('payment_status', ['refunded', 'chargeback'])
                             ->where(function ($settled) {
                                 $settled->whereHas('journalEntries')
                                     ->orWhere('mdr_fee_amount', '>', 0)
                                     ->orWhere('platform_fee_amount', '>', 0);
                             });
                      });
                })
        );
    }

    /**
     * Ringkasan Saldo QRIS & Status Rekening Toko
     */
    public function getSummary(Request $request)
    {
        $user = Auth::user();
        $store = $user->store;

        if (!$store) {
            return response()->json(['message' => 'Toko tidak ditemukan.'], Response::HTTP_NOT_FOUND);
        }

        // Ambil pengaturan platform global (tanpa StoreScope)
        $platformSettings = $this->getPlatformSettings();
        $platformFeePercent = $platformSettings['platform_fee_percent'];
        $mdrFeePercent = $platformSettings['midtrans_mdr_percent'];
        $minPayout = $platformSettings['platform_min_payout'];
        $payoutAdminFee = $platformSettings['platform_payout_fee'];

        // 1. Hitung Penjualan QRIS via PLATFORM DEVELOPER GATEWAY (wajib via gateway + midtrans_transaction_id)
        $platformSalesQuery = $this->applyGatewaySaleFilter(
            Sale::withoutGlobalScopes()
                ->where('store_id', $store->id)
                ->whereIn('payment_status', ['completed', 'paid'])
                ->where(function ($q) {
                    $q->whereNull('gateway_type')
                      ->orWhere('gateway_type', 'platform_developer');
                })
        );
        $platformSalesGross = (float) (clone $platformSalesQuery)->sum('final_amount');
        $platformGatewayRefunds = (float) (clone $platformSalesQuery)->sum('gateway_refunded_amount');

        $platformReturns = (float) \App\Models\SaleReturn::withoutGlobalScopes()
            ->whereHas('sale', function ($q) use ($store) {
                $q->withoutGlobalScopes()
                    ->where('store_id', $store->id)
                    ->whereIn('payment_status', ['completed', 'paid'])
                    ->where(function ($g) {
                        $g->whereNull('gateway_type')->orWhere('gateway_type', 'platform_developer');
                    });
                $this->applyGatewaySaleFilter($q);
            })
            ->sum('total_refund_amount') + $platformGatewayRefunds;

        $platformNetGross = (float) max(0, $platformSalesGross - $platformReturns);
        $feeTotals = $this->computePlatformFees($this->buildPlatformFeeSalesQuery($store->id), $platformSettings);
        $mdrFeeTotal = $feeTotals['mdr_fee_total'];
        $platformFeeTotal = $feeTotals['platform_fee_total'];
        $platformNetEarned = (float) floor(max(0, $platformSalesGross - $mdrFeeTotal - $platformFeeTotal - $platformReturns));

        // 2. Hitung Penjualan QRIS via MIDTRANS MANDIRI TOKO (Store Custom Key)
        $storeCustomSalesQuery = $this->applyGatewaySaleFilter(
            Sale::withoutGlobalScopes()
                ->where('store_id', $store->id)
                ->whereIn('payment_status', ['completed', 'paid'])
                ->where('gateway_type', 'store_custom')
        );
        $storeCustomSalesGross = (float) (clone $storeCustomSalesQuery)->sum('final_amount');
        $storeCustomGatewayRefunds = (float) (clone $storeCustomSalesQuery)->sum('gateway_refunded_amount');

        $storeCustomReturns = (float) \App\Models\SaleReturn::withoutGlobalScopes()
            ->whereHas('sale', function ($q) use ($store) {
                $q->withoutGlobalScopes()
                    ->where('store_id', $store->id)
                    ->whereIn('payment_status', ['completed', 'paid'])
                    ->where('gateway_type', 'store_custom');
                $this->applyGatewaySaleFilter($q);
            })
            ->sum('total_refund_amount') + $storeCustomGatewayRefunds;

        $alreadyCustomPayout = (float) PayoutRequest::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->whereNull('archived_at')
            ->where('payout_type', PayoutRequest::TYPE_STORE_CUSTOM)
            ->where('status', 'completed')
            ->sum('amount');

        $storeCustomNet = (float) floor(max(0, $storeCustomSalesGross - $storeCustomReturns - $alreadyCustomPayout));

        // Total yang sudah ditarik atau sedang diproses/rekonsiliasi dari Platform Developer (abaikan payout arsip pra-reset)
        $pendingPayout = (float) PayoutRequest::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->whereNull('archived_at')
            ->where('payout_type', PayoutRequest::TYPE_PLATFORM_DEVELOPER)
            ->whereIn('status', ['pending', 'processing', 'needs_reconciliation'])
            ->sum('amount');

        $completedPayout = (float) PayoutRequest::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->whereNull('archived_at')
            ->where('payout_type', PayoutRequest::TYPE_PLATFORM_DEVELOPER)
            ->where('status', 'completed')
            ->sum('amount');

        // Saldo yang bisa diklaim payout ke Developer MURNI dari Platform Developer saja!
        $availableBalance = (float) floor(max(0, $platformNetEarned - ($pendingPayout + $completedPayout)));

        return response()->json([
            'store' => [
                'id' => $store->id,
                'name' => $store->name,
                'code' => $store->code,
                'payout_bank_name' => $store->payout_bank_name,
                'payout_account_number' => $store->payout_account_number,
                'payout_account_holder' => $store->payout_account_holder,
                'is_bank_ready' => !empty($store->payout_bank_name) && !empty($store->payout_account_number) && !empty($store->payout_account_holder),
            ],
            'financials' => [
                'gross_qris_sales' => (float) $platformSalesGross,
                'qris_returns' => (float) $platformReturns,
                'net_sales_gross' => (float) $platformNetGross,
                'mdr_fee_percent' => $mdrFeePercent,
                'mdr_fee_total' => (float) $mdrFeeTotal,
                'platform_fee_percent' => $platformFeePercent,
                'platform_fee_total' => (float) $platformFeeTotal,
                'payout_admin_fee' => $payoutAdminFee,
                'net_qris_earned' => (float) $platformNetEarned,
                'available_balance' => (float) $availableBalance,
                'pending_amount' => (float) $pendingPayout,
                'completed_amount' => (float) $completedPayout,
                'min_payout_threshold' => $minPayout,
                'store_custom_gross' => (float) $storeCustomSalesGross,
                'store_custom_net' => (float) $storeCustomNet,
            ]
        ]);
    }

    /**
     * Riwayat Penarikan Dana Toko (tanpa membocorkan data akun Developer processor ke tenant)
     */
    public function getHistory(Request $request)
    {
        $user = Auth::user();
        $history = PayoutRequest::where('store_id', $user->store_id)
            ->with(['user:id,name'])
            ->latest()
            ->get();

        return response()->json(['data' => $history]);
    }

    /**
     * Validasi dan normalisasi data rekening pencairan milik toko sebelum request payout / pencairan mandiri.
     *
     * @return array{valid: bool, message?: string, bank_name?: string, account_number?: string, account_holder?: string}
     */
    private function validateStorePayoutBank(Store $store): array
    {
        $bankName = trim((string) ($store->payout_bank_name ?? ''));
        $accountNumber = trim((string) ($store->payout_account_number ?? ''));
        $accountHolder = trim((string) ($store->payout_account_holder ?? ''));

        if ($bankName === '' || $accountNumber === '' || $accountHolder === '') {
            return [
                'valid' => false,
                'message' => 'Rekening pencairan bank belum lengkap. Mohon lengkapi di Pengaturan Toko terlebih dahulu.',
            ];
        }

        if (mb_strlen($bankName) > 50) {
            return [
                'valid' => false,
                'message' => 'Nama bank pencairan maksimal 50 karakter. Mohon perbarui di Pengaturan Toko.',
            ];
        }

        if (mb_strlen($accountHolder) > 100) {
            return [
                'valid' => false,
                'message' => 'Nama pemilik rekening pencairan maksimal 100 karakter. Mohon perbarui di Pengaturan Toko.',
            ];
        }

        if (MidtransIrisService::resolveBankCode($bankName) === null) {
            return [
                'valid' => false,
                'message' => "Bank tujuan '{$bankName}' belum didukung oleh sistem pencairan Midtrans IRIS. Mohon pilih bank yang didukung di Pengaturan Toko.",
            ];
        }

        return [
            'valid' => true,
            'bank_name' => $bankName,
            'account_number' => $accountNumber,
            'account_holder' => $accountHolder,
        ];
    }

    /**
     * Ajukan Penarikan Dana QRIS (Request Payout)
     */
    public function requestPayout(Request $request)
    {
        $user = Auth::user();
        $store = $user->store;

        if (!$store) {
            return response()->json(['message' => 'Toko tidak ditemukan.'], Response::HTTP_NOT_FOUND);
        }

        $bankValidation = $this->validateStorePayoutBank($store);
        if (!$bankValidation['valid']) {
            return response()->json([
                'message' => $bankValidation['message']
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Ambil pengaturan platform global (tanpa StoreScope)
        $platformSettings = $this->getPlatformSettings();
        $platformFeePercent = $platformSettings['platform_fee_percent'];
        $mdrFeePercent = $platformSettings['midtrans_mdr_percent'];
        $minPayout = $platformSettings['platform_min_payout'];
        $payoutAdminFee = $platformSettings['platform_payout_fee'];

        $validated = $request->validate([
            'amount' => 'required|numeric|min:' . $minPayout . '|max:999999999999',
        ], [
            'amount.required' => 'Nominal penarikan wajib diisi.',
            'amount.numeric' => 'Nominal penarikan harus berupa angka.',
            'amount.min' => 'Batas minimal penarikan dana adalah Rp ' . number_format($minPayout, 0, ',', '.'),
            'amount.max' => 'Nominal penarikan melebihi batas maksimal yang diizinkan.',
        ]);

        $rawAmount = (float) $validated['amount'];
        if (abs($rawAmount - round($rawAmount, 0)) > 0.0001) {
            return response()->json([
                'message' => 'Nominal penarikan harus berupa bilangan bulat rupiah tanpa pecahan desimal.',
                'errors' => ['amount' => ['Nominal penarikan harus berupa bilangan bulat rupiah.']],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $requestedAmount = (float) round($rawAmount, 0);

        if ($requestedAmount <= $payoutAdminFee) {
            return response()->json([
                'message' => 'Nominal penarikan harus lebih besar dari biaya admin penarikan (Rp ' . number_format($payoutAdminFee, 0, ',', '.') . ').'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return DB::transaction(function () use ($store, $user, $requestedAmount, $platformSettings, $payoutAdminFee) {
            // Kunci baris store agar 2 request penarikan paralel tidak dapat double-withdraw
            $lockedStore = Store::lockForUpdate()->findOrFail($store->id);

            $lockedBank = $this->validateStorePayoutBank($lockedStore);
            if (!$lockedBank['valid']) {
                return response()->json([
                    'message' => $lockedBank['message']
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            // 1. Cek saldo tersedia HANYA dari Platform Developer Gateway (wajib via gateway + midtrans_transaction_id)
            $platformSalesQuery = $this->applyGatewaySaleFilter(
                Sale::withoutGlobalScopes()
                    ->where('store_id', $lockedStore->id)
                    ->whereIn('payment_status', ['completed', 'paid'])
                    ->where(function ($q) {
                        $q->whereNull('gateway_type')
                          ->orWhere('gateway_type', 'platform_developer');
                    })
            );
            $platformSalesGross = (float) (clone $platformSalesQuery)->sum('final_amount');
            $platformGatewayRefunds = (float) (clone $platformSalesQuery)->sum('gateway_refunded_amount');

            $platformReturns = (float) \App\Models\SaleReturn::withoutGlobalScopes()
                ->whereHas('sale', function ($q) use ($lockedStore) {
                    $q->withoutGlobalScopes()
                        ->where('store_id', $lockedStore->id)
                        ->whereIn('payment_status', ['completed', 'paid'])
                        ->where(function ($g) {
                            $g->whereNull('gateway_type')->orWhere('gateway_type', 'platform_developer');
                        });
                    $this->applyGatewaySaleFilter($q);
                })
                ->sum('total_refund_amount') + $platformGatewayRefunds;

            $feeTotals = $this->computePlatformFees($this->buildPlatformFeeSalesQuery($lockedStore->id), $platformSettings);
            $mdrTotal = $feeTotals['mdr_fee_total'];
            $feeTotal = $feeTotals['platform_fee_total'];
            $platformNetEarned = (float) floor(max(0, $platformSalesGross - $mdrTotal - $feeTotal - $platformReturns));

            $allocatedPayout = (float) PayoutRequest::withoutGlobalScopes()
                ->where('store_id', $lockedStore->id)
                ->whereNull('archived_at')
                ->where('payout_type', PayoutRequest::TYPE_PLATFORM_DEVELOPER)
                ->whereIn('status', ['pending', 'processing', 'completed', 'needs_reconciliation'])
                ->sum('amount');

            $availableBalance = (float) floor(max(0, $platformNetEarned - $allocatedPayout));

            if ($requestedAmount > $availableBalance) {
                return response()->json([
                    'message' => 'Nominal penarikan melebihi Saldo QRIS Platform Developer yang tersedia (Rp ' . number_format($availableBalance, 0, ',', '.') . '). Saldo Midtrans Mandiri toko Anda ditarik langsung via akun Midtrans toko Anda.'
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $netAmountToTransfer = (float) max(0, $requestedAmount - $payoutAdminFee);

            $payout = PayoutRequest::create([
                'store_id' => $lockedStore->id,
                'user_id' => $user->id,
                'amount' => $requestedAmount,
                'fee_amount' => $payoutAdminFee,
                'net_amount' => $netAmountToTransfer,
                'bank_name' => $lockedBank['bank_name'],
                'account_number' => $lockedBank['account_number'],
                'account_holder' => $lockedBank['account_holder'],
                'status' => 'pending',
                'payout_type' => PayoutRequest::TYPE_PLATFORM_DEVELOPER,
            ]);

            DB::afterCommit(function () use ($lockedStore, $payout) {
                StoreBroadcaster::dispatch(
                    $lockedStore->id,
                    StoreBroadcaster::EVENT_FINANCE_UPDATED,
                    'payouts',
                    'requested',
                    $payout->id
                );
            });

            return response()->json([
                'message' => 'Permintaan penarikan dana sebesar Rp ' . number_format($requestedAmount, 0, ',', '.') . ' (Diterima: Rp ' . number_format($netAmountToTransfer, 0, ',', '.') . ') berhasil diajukan!',
                'data' => $payout
            ], Response::HTTP_CREATED);
        });
    }

    /**
     * [Developer Portal] Ambil Semua Permintaan Payout Se-Platform
     */
    public function getDeveloperPayouts(Request $request)
    {
        $validated = $request->validate([
            'status' => 'nullable|string|in:pending,processing,completed,rejected,needs_reconciliation',
        ]);

        $query = PayoutRequest::withoutGlobalScopes()->with(['store', 'user', 'processor'])->latest();

        if (!empty($validated['status'])) {
            $query->where('status', $validated['status']);
        }

        $payouts = $query->get();

        return response()->json(['data' => $payouts]);
    }

    /**
     * [Developer Portal] Proses / Selesaikan Transfer Payout ke Toko
     */
    public function processDeveloperPayout(Request $request, $id)
    {
        $validated = $request->validate([
            'status' => 'required|in:completed,rejected',
            'reference_note' => 'nullable|string|max:500',
        ]);

        return DB::transaction(function () use ($id, $validated) {
            $payout = PayoutRequest::withoutGlobalScopes()->lockForUpdate()->findOrFail($id);

            if ($payout->status !== 'pending') {
                return response()->json([
                    'message' => 'Permintaan penarikan ini sudah pernah diproses sebelumnya.'
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $payout->update([
                'status' => $validated['status'],
                'reference_note' => $validated['reference_note'] ?? null,
                'processed_by' => Auth::id(),
                'processed_at' => now(),
            ]);

            if ($validated['status'] === 'completed') {
                $this->recordPayoutJournals($payout);
            }

            DB::afterCommit(function () use ($payout, $validated) {
                StoreBroadcaster::dispatch(
                    $payout->store_id,
                    StoreBroadcaster::EVENT_FINANCE_UPDATED,
                    'payouts',
                    $validated['status'],
                    $payout->id
                );
            });

            $statusLabel = $validated['status'] === 'completed' ? 'diselesaikan (sudah ditransfer)' : 'ditolak';

            return response()->json([
                'message' => "Penarikan dana toko {$payout->store?->name} berhasil {$statusLabel}.",
                'data' => $payout->load(['store', 'user'])
            ]);
        });
    }

    /**
     * [Developer Portal] Selesaikan Payout yang tertahan di status needs_reconciliation atau processing.
     */
    public function resolveReconciliation(Request $request, $id)
    {
        $validated = $request->validate([
            'resolution' => 'required|in:completed,failed',
            'reference_note' => 'required|string|min:3|max:500',
        ], [
            'resolution.required' => 'Keputusan rekonsiliasi wajib dipilih.',
            'resolution.in' => 'Keputusan rekonsiliasi harus completed atau failed.',
            'reference_note.required' => 'Catatan / referensi rekonsiliasi wajib diisi.',
        ]);

        return DB::transaction(function () use ($id, $validated) {
            $payout = PayoutRequest::withoutGlobalScopes()->lockForUpdate()->findOrFail($id);

            if (!in_array($payout->status, ['needs_reconciliation', 'processing'], true)) {
                return response()->json([
                    'message' => 'Permintaan penarikan ini tidak berada pada status needs_reconciliation atau processing.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $newStatus = $validated['resolution'] === 'completed' ? 'completed' : 'rejected';
            $cleanNote = trim($validated['reference_note']);

            $payout->update([
                'status' => $newStatus,
                'reference_note' => $cleanNote,
                'processed_by' => Auth::id(),
                'processed_at' => now(),
            ]);

            if ($newStatus === 'completed') {
                $this->recordPayoutJournals($payout);
            }

            Log::info('Developer resolved payout reconciliation', [
                'payout_id' => $payout->id,
                'store_id' => $payout->store_id,
                'resolution' => $validated['resolution'],
                'new_status' => $newStatus,
                'processed_by' => Auth::id(),
            ]);

            DB::afterCommit(function () use ($payout, $newStatus) {
                StoreBroadcaster::dispatch(
                    $payout->store_id,
                    StoreBroadcaster::EVENT_FINANCE_UPDATED,
                    'payouts',
                    $newStatus,
                    $payout->id
                );
            });

            $label = $newStatus === 'completed'
                ? 'diselesaikan (completed) dan jurnal telah dibukukan'
                : 'ditandai gagal (rejected) dan saldo toko telah dibebaskan';

            return response()->json([
                'message' => "Rekonsiliasi pencairan #{$payout->id} berhasil {$label}.",
                'data' => $payout->fresh()->load(['store', 'user']),
            ]);
        });
    }

    /**
     * [Developer Portal] Eksekusi Transfer Otomatis Instan via Midtrans IRIS
     */
    public function disburseIrisPayout(Request $request, $id, MidtransIrisService $irisService)
    {
        // Langkah 1: Validasi status & kelengkapan akun akuntansi wajib SEBELUM memanggil API IRIS,
        // lalu lakukan atomic lock & transisi status pending -> processing + idempotency_key deterministik.
        $precheckError = null;

        $lockedPayout = DB::transaction(function () use ($id, &$precheckError) {
            $payout = PayoutRequest::withoutGlobalScopes()->with(['store', 'user'])->lockForUpdate()->findOrFail($id);

            if ($payout->status !== 'pending') {
                $precheckError = 'Permintaan penarikan ini sudah pernah diproses sebelumnya.';
                return null;
            }

            // Validasi keberadaan akun akuntansi wajib (1102, 3102, 3101, 5102) SEBELUM memanggil API IRIS
            $requiredCodes = ['1102', '3102', '3101', '5102'];
            $existingCodes = Account::withoutGlobalScopes()
                ->where('store_id', $payout->store_id)
                ->whereIn('code', $requiredCodes)
                ->pluck('code')
                ->all();
            $missingCodes = array_values(array_diff($requiredCodes, $existingCodes));

            if (!empty($missingCodes)) {
                $precheckError = 'Akun akuntansi wajib belum lengkap untuk toko ini (kode hilang: ' . implode(', ', $missingCodes) . '). Transfer IRIS dibatalkan sebelum dieksekusi.';
                return null;
            }

            $idempotencyKey = $payout->idempotency_key ?: ('IRIS-PAYOUT-' . $payout->id);
            $payout->update([
                'status' => 'processing',
                'idempotency_key' => $idempotencyKey,
            ]);

            return $payout->fresh(['store', 'user']);
        });

        if (!$lockedPayout) {
            return response()->json([
                'message' => $precheckError ?? 'Permintaan penarikan ini sudah pernah diproses sebelumnya.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Langkah 2: Panggil API eksternal Midtrans IRIS di luar transaksi DB agar tidak menahan row lock
        try {
            $disburseResult = $irisService->createPayout($lockedPayout);
        } catch (\Throwable $e) {
            $isConfirmedClientOrConfigRejection =
                in_array($e->getCode(), [
                    MidtransIrisService::ERROR_CONFIG,
                    MidtransIrisService::ERROR_CLIENT_REJECTED,
                ], true)
                || ($e->getCode() >= 400 && $e->getCode() < 500)
                || ($e instanceof RequestException && $e->response && $e->response->status() >= 400 && $e->response->status() < 500);

            if ($isConfirmedClientOrConfigRejection) {
                // Penolakan eksplisit 4xx dari IRIS atau error konfigurasi pre-flight (tidak ada dana berpindah) -> aman revert ke pending
                DB::transaction(function () use ($id) {
                    $payout = PayoutRequest::withoutGlobalScopes()->lockForUpdate()->find($id);
                    if ($payout && $payout->status === 'processing') {
                        $payout->update(['status' => 'pending']);
                    }
                });

                return response()->json([
                    'message' => 'Gagal mengeksekusi transfer otomatis: ' . $e->getMessage()
                ], Response::HTTP_BAD_GATEWAY);
            }

            // Timeout / ConnectionException / 5xx -> status transfer TIDAK PASTI!
            // JANGAN kembalikan ke pending agar Developer tidak tidak sengaja double-transfer; tandai needs_reconciliation!
            Log::critical('[IRIS_DISBURSEMENT_UNCERTAIN] Transfer Midtrans IRIS mengalami timeout/gangguan jaringan. Status ditahan sebagai needs_reconciliation.', [
                'payout_id' => $lockedPayout->id,
                'store_id' => $lockedPayout->store_id,
                'idempotency_key' => $lockedPayout->idempotency_key,
                'amount' => $lockedPayout->amount,
                'net_amount' => $lockedPayout->net_amount,
                'exception' => get_class($e),
                'error' => $e->getMessage(),
            ]);

            DB::transaction(function () use ($id, $lockedPayout, $e) {
                $payout = PayoutRequest::withoutGlobalScopes()->lockForUpdate()->find($id);
                if ($payout && $payout->status === 'processing') {
                    $payout->update([
                        'status' => 'needs_reconciliation',
                        'reference_note' => "PERLU REKONSILIASI (Idempotency: {$lockedPayout->idempotency_key}): Respon Midtrans IRIS tidak pasti ({$e->getMessage()}). Verifikasi di dashboard IRIS sebelum tindakan lanjut.",
                    ]);
                }
            });

            return response()->json([
                'status' => 'needs_reconciliation',
                'message' => 'Respon dari Midtrans IRIS tidak pasti (timeout/gangguan jaringan). Status ditandai needs_reconciliation untuk mencegah transfer ganda.',
            ], Response::HTTP_BAD_GATEWAY);
        }

        // Langkah 3: Finalisasi status berdasarkan status aktual dari Midtrans IRIS.
        // HANYA set 'completed' + posting jurnal jika status respons IRIS benar-benar 'completed'.
        $irisStatus = strtolower(trim((string) ($disburseResult['status'] ?? 'queued')));
        $refNo = (string) ($disburseResult['reference_no'] ?? $lockedPayout->idempotency_key);

        try {
            $finalPayout = DB::transaction(function () use ($id, $irisStatus, $refNo) {
                $payout = PayoutRequest::withoutGlobalScopes()->lockForUpdate()->findOrFail($id);

                if ($payout->status !== 'processing') {
                    return $payout->fresh()->load(['store', 'user']);
                }

                if ($irisStatus === 'completed') {
                    $payout->update([
                        'status' => 'completed',
                        'iris_reference_no' => $refNo,
                        'reference_note' => "Transfer Otomatis Midtrans IRIS (Ref: {$refNo})",
                        'processed_by' => Auth::id(),
                        'processed_at' => now(),
                    ]);

                    $this->recordPayoutJournals($payout);

                    DB::afterCommit(function () use ($payout) {
                        StoreBroadcaster::dispatch(
                            $payout->store_id,
                            StoreBroadcaster::EVENT_FINANCE_UPDATED,
                            'payouts',
                            'disbursed',
                            $payout->id
                        );
                    });
                } elseif ($irisStatus === 'failed') {
                    $payout->update([
                        'status' => 'rejected',
                        'iris_reference_no' => $refNo,
                        'reference_note' => "Transfer Midtrans IRIS GAGAL (Ref: {$refNo})",
                        'processed_by' => Auth::id(),
                        'processed_at' => now(),
                    ]);

                    DB::afterCommit(function () use ($payout) {
                        StoreBroadcaster::dispatch(
                            $payout->store_id,
                            StoreBroadcaster::EVENT_FINANCE_UPDATED,
                            'payouts',
                            'rejected',
                            $payout->id
                        );
                    });
                } else {
                    // Status 'queued' / 'processed' -> tetap 'processing', simpan reference_no, BELUM catat jurnal
                    $payout->update([
                        'status' => 'processing',
                        'iris_reference_no' => $refNo,
                        'reference_note' => "Menunggu konfirmasi Midtrans IRIS (Status: {$irisStatus}, Ref: {$refNo})",
                    ]);

                    DB::afterCommit(function () use ($payout) {
                        StoreBroadcaster::dispatch(
                            $payout->store_id,
                            StoreBroadcaster::EVENT_FINANCE_UPDATED,
                            'payouts',
                            'processing',
                            $payout->id
                        );
                    });
                }

                return $payout->fresh()->load(['store', 'user']);
            });
        } catch (\Throwable $e) {
            Log::critical('[IRIS_DISBURSEMENT_DB_FINALIZE_FAILED] Transfer Midtrans IRIS BERHASIL namun finalisasi DB/jurnal gagal! Reference wajib direkonsiliasi.', [
                'payout_id' => $lockedPayout->id,
                'store_id' => $lockedPayout->store_id,
                'idempotency_key' => $lockedPayout->idempotency_key,
                'reference_no' => $refNo,
                'disburse_result' => $disburseResult,
                'error' => $e->getMessage(),
            ]);

            try {
                PayoutRequest::withoutGlobalScopes()
                    ->where('id', $id)
                    ->where('status', 'processing')
                    ->update([
                        'status' => 'needs_reconciliation',
                        'iris_reference_no' => $refNo,
                        'reference_note' => "PERLU REKONSILIASI: Transfer IRIS BERHASIL (Ref: {$refNo}, Idempotency: {$lockedPayout->idempotency_key}) namun gagal finalisasi DB/jurnal: {$e->getMessage()}",
                        'processed_by' => Auth::id(),
                        'processed_at' => now(),
                    ]);
            } catch (\Throwable $persistErr) {
                Log::critical("[IRIS_DISBURSEMENT_PERSIST_RECONCILIATION_FAILED] Gagal menyimpan status needs_reconciliation untuk Payout #{$id} (Ref: {$refNo}): " . $persistErr->getMessage());
            }

            return response()->json([
                'status' => 'needs_reconciliation',
                'reference_no' => $refNo,
                'message' => "Transfer Midtrans IRIS berhasil (Ref: {$refNo}), namun terjadi kendala saat finalisasi pencatatan internal. Status ditandai needs_reconciliation.",
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }

        $msg = match ($finalPayout->status) {
            'completed' => "Dana sebesar Rp " . number_format($finalPayout->amount, 0, ',', '.') . " berhasil ditransfer otomatis ke rekening {$finalPayout->bank_name} ({$finalPayout->account_number}) a.n {$finalPayout->account_holder} via Midtrans IRIS!",
            'rejected' => "Transfer Midtrans IRIS gagal (Ref: {$refNo}). Saldo toko telah dikembalikan.",
            default => "Permintaan transfer dikirim ke Midtrans IRIS dengan status '{$irisStatus}' (Ref: {$refNo}). Gunakan Sinkronisasi IRIS untuk memfinalisasi setelah selesai.",
        };

        return response()->json([
            'message' => $msg,
            'data' => $finalPayout,
            'disbursement' => $disburseResult
        ]);
    }

    /**
     * [Developer Portal] Sinkronkan status payout IRIS yang masih 'processing' via GET /payouts/{reference_no}.
     */
    public function syncIrisPayout(Request $request, $id, MidtransIrisService $irisService)
    {
        $payout = PayoutRequest::withoutGlobalScopes()->findOrFail($id);

        if ($payout->status !== 'processing') {
            return response()->json([
                'message' => 'Hanya payout berstatus processing yang dapat disinkronkan dengan Midtrans IRIS.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (empty($payout->iris_reference_no)) {
            return response()->json([
                'message' => 'Payout ini tidak memiliki nomor referensi IRIS (iris_reference_no). Gunakan fitur rekonsiliasi manual.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        try {
            $syncResult = $this->syncSingleIrisPayout($payout, $irisService, Auth::id());
        } catch (\Throwable $e) {
            return response()->json([
                'message' => 'Gagal menyinkronkan status payout dari Midtrans IRIS: ' . $e->getMessage(),
            ], Response::HTTP_BAD_GATEWAY);
        }

        return response()->json([
            'message' => $syncResult['message'],
            'iris_status' => $syncResult['iris_status'],
            'data' => $syncResult['payout']->load(['store', 'user']),
        ]);
    }

    /**
     * Helper sinkronisasi satu payout IRIS (dipakai oleh endpoint API dan Artisan command payouts:sync-iris).
     */
    public function syncSingleIrisPayout(PayoutRequest $payout, MidtransIrisService $irisService, ?int $actorId = null): array
    {
        $details = $irisService->getPayoutDetails((string) $payout->iris_reference_no);
        $irisStatus = strtolower(trim((string) ($details['status'] ?? 'processing')));
        $refNo = (string) ($details['reference_no'] ?? $payout->iris_reference_no);
        $errDetail = $details['error_message'] ?? null;

        try {
            $updated = DB::transaction(function () use ($payout, $irisStatus, $refNo, $errDetail, $actorId) {
                $locked = PayoutRequest::withoutGlobalScopes()->lockForUpdate()->findOrFail($payout->id);
                if ($locked->status !== 'processing') {
                    return $locked;
                }

                if ($irisStatus === 'completed') {
                    $locked->update([
                        'status' => 'completed',
                        'reference_note' => "Transfer Otomatis Midtrans IRIS Terkonfirmasi (Ref: {$refNo})",
                        'processed_by' => $actorId ?? $locked->processed_by,
                        'processed_at' => now(),
                    ]);
                    $this->recordPayoutJournals($locked);

                    DB::afterCommit(function () use ($locked) {
                        StoreBroadcaster::dispatch(
                            $locked->store_id,
                            StoreBroadcaster::EVENT_FINANCE_UPDATED,
                            'payouts',
                            'completed',
                            $locked->id
                        );
                    });
                } elseif ($irisStatus === 'failed') {
                    $note = "Transfer Midtrans IRIS GAGAL (Ref: {$refNo})" . ($errDetail ? " - {$errDetail}" : '');
                    $locked->update([
                        'status' => 'rejected',
                        'reference_note' => $note,
                        'processed_by' => $actorId ?? $locked->processed_by,
                        'processed_at' => now(),
                    ]);

                    DB::afterCommit(function () use ($locked) {
                        StoreBroadcaster::dispatch(
                            $locked->store_id,
                            StoreBroadcaster::EVENT_FINANCE_UPDATED,
                            'payouts',
                            'rejected',
                            $locked->id
                        );
                    });
                }

                return $locked->fresh();
            });
        } catch (\Throwable $e) {
            if ($irisStatus === 'completed') {
                Log::critical('[IRIS_SYNC_FINALIZE_FAILED] Sinkronisasi IRIS mengonfirmasi payout completed namun gagal mencatat jurnal/finalisasi DB. Status ditandai needs_reconciliation.', [
                    'payout_id' => $payout->id,
                    'store_id' => $payout->store_id,
                    'reference_no' => $refNo,
                    'error' => $e->getMessage(),
                ]);

                try {
                    PayoutRequest::withoutGlobalScopes()
                        ->where('id', $payout->id)
                        ->where('status', 'processing')
                        ->update([
                            'status' => 'needs_reconciliation',
                            'reference_note' => "PERLU REKONSILIASI: Sinkronisasi IRIS mengonfirmasi transfer selesai (Ref: {$refNo}) namun gagal finalisasi DB/jurnal: {$e->getMessage()}",
                            'processed_by' => $actorId ?? $payout->processed_by,
                            'processed_at' => now(),
                        ]);
                } catch (\Throwable $persistErr) {
                    Log::critical("[IRIS_SYNC_PERSIST_RECONCILIATION_FAILED] Gagal menyimpan status needs_reconciliation untuk Payout #{$payout->id} (Ref: {$refNo}): " . $persistErr->getMessage());
                }
            }

            throw $e;
        }

        $message = match ($updated->status) {
            'completed' => "Payout #{$updated->id} terkonfirmasi selesai (completed) di IRIS dan jurnal telah dicatat.",
            'rejected' => "Payout #{$updated->id} gagal di IRIS (rejected) dan saldo toko telah dibebaskan.",
            default => "Payout #{$updated->id} masih diproses di Midtrans IRIS (status: {$irisStatus}).",
        };

        return [
            'iris_status' => $irisStatus,
            'payout' => $updated,
            'message' => $message,
        ];
    }

    /**
     * Catat jurnal penarikan & biaya admin penarikan ke Buku Besar toko
     */
    protected function recordPayoutJournals(PayoutRequest $payout): void
    {
        if ($payout->journalEntries()->withoutGlobalScopes()->exists()) {
            return;
        }

        $storeId = $payout->store_id;
        // Kunci akun wajib dalam urutan id ASC deterministik untuk mencegah race condition & deadlock AB-BA
        $lockedAccounts = Account::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->whereIn('code', ['1102', '3101', '3102', '5102'])
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->keyBy('code');

        $digitalAccount = $lockedAccounts->get('1102');
        $retainedEarningsAccount = $lockedAccounts->get('3102');
        $equityAccount = $lockedAccounts->get('3101');
        $expenseAccount = $lockedAccounts->get('5102');

        if (!$digitalAccount) {
            throw new \RuntimeException("Akun Saldo Digital / Bank (1102) tidak ditemukan untuk toko #{$storeId}.");
        }

        $grossAmount = round((float) $payout->amount, 2);
        $feeAmount = round((float) ($payout->fee_amount ?? 0), 2);
        $netAmount = round($grossAmount - $feeAmount, 2);

        // Hitung sisa Laba Ditahan toko saat ini secara Net (memperhitungkan beban biaya admin pencairan ini agar 3102 tidak menjadi negatif)
        $retainedEarnings = 0.0;
        if ($retainedEarningsAccount) {
            $netRevenue = (float) (JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->whereHas('account', fn($q) => $q->withoutGlobalScopes()->where('type', 'Pendapatan'))
                ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as net')
                ->value('net') ?? 0);
            $netExpense = (float) (JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->whereHas('account', fn($q) => $q->withoutGlobalScopes()->where('type', 'Biaya'))
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')
                ->value('net') ?? 0);
            $priorAllocations = (float) (JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('account_id', $retainedEarningsAccount->id)
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')
                ->value('net') ?? 0);
            $retainedEarnings = round(($netRevenue - $netExpense) - $priorAllocations, 2);
        }

        $availableRetainedAfterFee = max(0.0, round($retainedEarnings - $feeAmount, 2));
        $fromRetained = $retainedEarningsAccount ? round(min($availableRetainedAfterFee, $netAmount), 2) : 0.0;
        $fromEquity = round($netAmount - $fromRetained, 2);

        // Pastikan seluruh akun yang diperlukan tersedia agar jurnal selalu seimbang (Debit === Kredit)
        if ($fromRetained > 0 && !$retainedEarningsAccount) {
            throw new \RuntimeException("Akun Laba Ditahan (3102) tidak ditemukan untuk toko #{$storeId}.");
        }
        if ($fromEquity > 0 && !$equityAccount) {
            throw new \RuntimeException("Akun Modal Pemilik (3101) tidak ditemukan untuk toko #{$storeId}.");
        }
        if ($feeAmount > 0 && !$expenseAccount) {
            throw new \RuntimeException("Akun Biaya Operasional (5102) tidak ditemukan untuk toko #{$storeId}.");
        }

        $totalDebit = $fromRetained + $fromEquity + $feeAmount;
        $totalCredit = $grossAmount;
        if (abs($totalDebit - $totalCredit) > 0.01) {
            throw new \RuntimeException("Jurnal pencairan dana tidak seimbang (Debit: {$totalDebit}, Kredit: {$totalCredit}).");
        }

        // 1. Debit Laba Ditahan (3102) - Uang QRIS masuk langsung ke rekening pribadi Bos (Dividen/Laba Diambil)
        if ($fromRetained > 0) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $retainedEarningsAccount->id,
                'date' => now(),
                'debit' => $fromRetained,
                'credit' => 0,
                'description' => "Pencairan QRIS ke Rekening Pribadi Bos (Potong Laba Ditahan) (#PAY-{$payout->id})",
                'journalable_id' => $payout->id,
                'journalable_type' => PayoutRequest::class,
            ]);
        }

        // 2. Jika sisa Laba Ditahan tidak mencukupi, debit Modal Pokok Pemilik (3101 - Prive / Tarik Modal)
        if ($fromEquity > 0) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $equityAccount->id,
                'date' => now(),
                'debit' => $fromEquity,
                'credit' => 0,
                'description' => "Pencairan QRIS ke Rekening Pribadi Bos (Potong Modal Pokok) (#PAY-{$payout->id})",
                'journalable_id' => $payout->id,
                'journalable_type' => PayoutRequest::class,
            ]);
        }

        // 3. Debit Biaya Admin Penarikan (5102) jika ada fee transfer / admin
        if ($feeAmount > 0) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $expenseAccount->id,
                'date' => now(),
                'debit' => $feeAmount,
                'credit' => 0,
                'description' => "Biaya Admin Penarikan Dana QRIS (#PAY-{$payout->id})",
                'journalable_id' => $payout->id,
                'journalable_type' => PayoutRequest::class,
            ]);
        }

        // 4. Kredit Saldo Digital Midtrans (1102) sebesar total yang ditarik kotor
        JournalEntry::create([
            'store_id' => $storeId,
            'account_id' => $digitalAccount->id,
            'date' => now(),
            'debit' => 0,
            'credit' => $grossAmount,
            'description' => "Pencairan Saldo QRIS (#PAY-{$payout->id})",
            'journalable_id' => $payout->id,
            'journalable_type' => PayoutRequest::class,
        ]);
    }

    /**
     * Eksekusi Pencairan Saldo Midtrans Mandiri Toko (Direct Self Payout)
     */
    public function directCustomPayout(Request $request)
    {
        $user = Auth::user();
        $store = $user->store;

        if (!$store) {
            return response()->json(['message' => 'Toko tidak ditemukan.'], Response::HTTP_NOT_FOUND);
        }

        $bankValidation = $this->validateStorePayoutBank($store);
        if (!$bankValidation['valid']) {
            return response()->json([
                'message' => $bankValidation['message']
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $validated = $request->validate([
            'amount' => 'required|numeric|min:10000|max:999999999999',
        ], [
            'amount.required' => 'Nominal pencairan wajib diisi.',
            'amount.numeric' => 'Nominal pencairan harus berupa angka.',
            'amount.min' => 'Batas minimal pencairan dana adalah Rp 10.000',
            'amount.max' => 'Nominal pencairan melebihi batas maksimal yang diizinkan.',
        ]);

        $rawAmount = (float) $validated['amount'];
        if (abs($rawAmount - round($rawAmount, 0)) > 0.0001) {
            return response()->json([
                'message' => 'Nominal pencairan harus berupa bilangan bulat rupiah tanpa pecahan desimal.',
                'errors' => ['amount' => ['Nominal pencairan harus berupa bilangan bulat rupiah.']],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $requestedAmount = (float) round($rawAmount, 0);

        return DB::transaction(function () use ($store, $user, $requestedAmount) {
            // Kunci baris store agar 2 request pencairan mandiri paralel tidak double-withdraw
            $lockedStore = Store::lockForUpdate()->findOrFail($store->id);

            $lockedBank = $this->validateStorePayoutBank($lockedStore);
            if (!$lockedBank['valid']) {
                return response()->json([
                    'message' => $lockedBank['message']
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            // Kunci akun akuntansi terkait dalam urutan id ASC deterministik & pastikan saldo Bank (1102) di Buku Besar mencukupi
            $lockedAccounts = Account::withoutGlobalScopes()
                ->where('store_id', $lockedStore->id)
                ->whereIn('code', ['1102', '3101', '3102', '5102'])
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('code');

            $digitalAccount = $lockedAccounts->get('1102');
            if (!$digitalAccount) {
                return response()->json([
                    'message' => 'Akun Saldo Digital / Bank (1102) tidak ditemukan untuk toko ini.',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            // Hitung Saldo Midtrans Mandiri Toko yang Tersedia (wajib via gateway + midtrans_transaction_id)
            $storeCustomSalesQuery = $this->applyGatewaySaleFilter(
                Sale::withoutGlobalScopes()
                    ->where('store_id', $lockedStore->id)
                    ->whereIn('payment_status', ['completed', 'paid'])
                    ->where('gateway_type', 'store_custom')
            );
            $storeCustomSalesGross = (float) (clone $storeCustomSalesQuery)->sum('final_amount');
            $storeCustomGatewayRefunds = (float) (clone $storeCustomSalesQuery)->sum('gateway_refunded_amount');

            $storeCustomReturns = (float) \App\Models\SaleReturn::withoutGlobalScopes()
                ->whereHas('sale', function ($q) use ($lockedStore) {
                    $q->withoutGlobalScopes()
                        ->where('store_id', $lockedStore->id)
                        ->whereIn('payment_status', ['completed', 'paid'])
                        ->where('gateway_type', 'store_custom');
                    $this->applyGatewaySaleFilter($q);
                })
                ->sum('total_refund_amount') + $storeCustomGatewayRefunds;

            $alreadyCustomPayout = (float) PayoutRequest::withoutGlobalScopes()
                ->where('store_id', $lockedStore->id)
                ->whereNull('archived_at')
                ->where('payout_type', PayoutRequest::TYPE_STORE_CUSTOM)
                ->where('status', 'completed')
                ->sum('amount');

            $availableCustomBalance = (float) floor(max(0, $storeCustomSalesGross - $storeCustomReturns - $alreadyCustomPayout));

            if ($requestedAmount > $availableCustomBalance) {
                return response()->json([
                    'message' => 'Nominal pencairan melebihi Saldo Midtrans Mandiri toko yang tersedia (Rp ' . number_format($availableCustomBalance, 0, ',', '.') . ')'
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $bankLedgerBalance = (float) (JournalEntry::withoutGlobalScopes()
                ->where('store_id', $lockedStore->id)
                ->where('account_id', $digitalAccount->id)
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as bal')
                ->value('bal') ?? 0);

            if ($bankLedgerBalance + 0.001 < $requestedAmount) {
                return response()->json([
                    'message' => 'Saldo akun Bank / Digital (1102) di Buku Besar tidak mencukupi untuk pencairan mandiri sebesar Rp ' . number_format($requestedAmount, 0, ',', '.') . ' (Saldo 1102 tersedia: Rp ' . number_format(max(0, $bankLedgerBalance), 0, ',', '.') . ').',
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $referenceNo = 'IRIS-STORE-' . time() . '-' . random_int(100, 999);

            // Buat PayoutRequest bertipe 'completed' (pencairan mandiri langsung cair) dengan payout_type eksplisit
            $payout = PayoutRequest::create([
                'store_id' => $lockedStore->id,
                'user_id' => $user->id,
                'amount' => $requestedAmount,
                'fee_amount' => 0,
                'net_amount' => $requestedAmount,
                'bank_name' => $lockedBank['bank_name'],
                'account_number' => $lockedBank['account_number'],
                'account_holder' => $lockedBank['account_holder'],
                'status' => 'completed',
                'payout_type' => PayoutRequest::TYPE_STORE_CUSTOM,
                'reference_note' => "Pencairan Mandiri via Midtrans Toko (Ref: {$referenceNo})",
                'processed_by' => $user->id,
                'processed_at' => now(),
            ]);

            // Buat Jurnal Akuntansi Otomatis
            $this->recordPayoutJournals($payout);

            DB::afterCommit(function () use ($payout) {
                StoreBroadcaster::dispatch(
                    $payout->store_id,
                    StoreBroadcaster::EVENT_FINANCE_UPDATED,
                    'payouts',
                    'disbursed',
                    $payout->id
                );
            });

            return response()->json([
                'message' => 'Pencairan saldo Midtrans Mandiri sebesar Rp ' . number_format($requestedAmount, 0, ',', '.') . ' berhasil dieksekusi ke rekening bank Anda!',
                'data' => $payout,
                'reference_no' => $referenceNo,
            ]);
        });
    }
}
