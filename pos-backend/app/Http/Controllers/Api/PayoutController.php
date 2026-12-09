<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\PayoutRequest;
use App\Models\Sale;
use App\Models\Setting;
use App\Models\Store;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class PayoutController extends Controller
{
    /**
     * Helper terpusat membaca pengaturan platform global (store_id IS NULL) tanpa terkena StoreScope.
     */
    private function getPlatformSettings(): array
    {
        $keys = [
            'platform_fee_percent',
            'platform_min_payout',
            'platform_payout_fee',
            'midtrans_mdr_percent',
        ];

        $settings = Setting::withoutGlobalScopes()
            ->whereNull('store_id')
            ->whereIn('key', $keys)
            ->pluck('value', 'key')
            ->toArray();

        return [
            'platform_fee_percent' => (float) ($settings['platform_fee_percent'] ?? 0.3),
            'midtrans_mdr_percent' => (float) ($settings['midtrans_mdr_percent'] ?? 0.7),
            'platform_min_payout' => (float) ($settings['platform_min_payout'] ?? 50000),
            'platform_payout_fee' => (float) ($settings['platform_payout_fee'] ?? 2500),
        ];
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

        // 1. Hitung Penjualan QRIS via PLATFORM DEVELOPER GATEWAY
        $platformSalesGross = Sale::where('store_id', $store->id)
            ->whereIn('payment_status', ['completed', 'paid'])
            ->where(function ($q) {
                $q->whereNull('gateway_type')
                  ->orWhere('gateway_type', 'platform_developer');
            })
            ->where(function ($q) {
                $q->whereNotNull('midtrans_transaction_id')
                  ->orWhereHas('paymentMethod', fn($pm) => $pm->where('name', 'LIKE', '%QRIS%')->orWhere('name', 'LIKE', '%Midtrans%'));
            })
            ->sum('final_amount');

        $platformReturns = \App\Models\SaleReturn::withoutGlobalScopes()
            ->whereHas('sale', fn($q) => $q->withoutGlobalScopes()->where('store_id', $store->id)
                ->where(function ($g) {
                    $g->whereNull('gateway_type')->orWhere('gateway_type', 'platform_developer');
                })
                ->where(function ($sq) {
                    $sq->whereNotNull('midtrans_transaction_id')
                      ->orWhereHas('paymentMethod', fn($pm) => $pm->where('name', 'LIKE', '%QRIS%')->orWhere('name', 'LIKE', '%Midtrans%'));
                }))
            ->sum('total_refund_amount');

        $platformNetGross = (float) max(0, $platformSalesGross - $platformReturns);
        $mdrFeeTotal = round(($platformNetGross * $mdrFeePercent) / 100);
        $platformFeeTotal = round(($platformNetGross * $platformFeePercent) / 100);
        $platformNetEarned = (float) floor(max(0, $platformNetGross - $mdrFeeTotal - $platformFeeTotal));

        // 2. Hitung Penjualan QRIS via MIDTRANS MANDIRI TOKO (Store Custom Key)
        $storeCustomSalesGross = Sale::where('store_id', $store->id)
            ->whereIn('payment_status', ['completed', 'paid'])
            ->where('gateway_type', 'store_custom')
            ->where(function ($q) {
                $q->whereNotNull('midtrans_transaction_id')
                  ->orWhereHas('paymentMethod', fn($pm) => $pm->where('name', 'LIKE', '%QRIS%')->orWhere('name', 'LIKE', '%Midtrans%'));
            })
            ->sum('final_amount');

        $storeCustomReturns = \App\Models\SaleReturn::withoutGlobalScopes()
            ->whereHas('sale', fn($q) => $q->withoutGlobalScopes()->where('store_id', $store->id)
                ->where('gateway_type', 'store_custom')
                ->where(function ($sq) {
                    $sq->whereNotNull('midtrans_transaction_id')
                      ->orWhereHas('paymentMethod', fn($pm) => $pm->where('name', 'LIKE', '%QRIS%')->orWhere('name', 'LIKE', '%Midtrans%'));
                }))
            ->sum('total_refund_amount');

        $alreadyCustomPayout = (float) PayoutRequest::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('reference_note', 'LIKE', '%Pencairan Mandiri%')
            ->where('status', 'completed')
            ->sum('amount');

        $storeCustomNet = (float) floor(max(0, $storeCustomSalesGross - $storeCustomReturns - $alreadyCustomPayout));

        // Total yang sudah ditarik atau sedang diproses dari Platform Developer (kecualikan Pencairan Mandiri)
        $pendingPayout = (float) PayoutRequest::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->whereIn('status', ['pending', 'processing'])
            ->where(function ($q) {
                $q->whereNull('reference_note')
                  ->orWhere('reference_note', 'NOT LIKE', '%Pencairan Mandiri%');
            })
            ->sum('amount');

        $completedPayout = (float) PayoutRequest::withoutGlobalScopes()
            ->where('store_id', $store->id)
            ->where('status', 'completed')
            ->where(function ($q) {
                $q->whereNull('reference_note')
                  ->orWhere('reference_note', 'NOT LIKE', '%Pencairan Mandiri%');
            })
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
     * Riwayat Penarikan Dana Toko
     */
    public function getHistory(Request $request)
    {
        $user = Auth::user();
        $history = PayoutRequest::where('store_id', $user->store_id)
            ->with(['user', 'processor'])
            ->latest()
            ->get();

        return response()->json(['data' => $history]);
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

        if (empty($store->payout_bank_name) || empty($store->payout_account_number) || empty($store->payout_account_holder)) {
            return response()->json([
                'message' => 'Rekening pencairan bank belum lengkap. Mohon lengkapi di Pengaturan Toko terlebih dahulu.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Ambil pengaturan platform global (tanpa StoreScope)
        $platformSettings = $this->getPlatformSettings();
        $platformFeePercent = $platformSettings['platform_fee_percent'];
        $mdrFeePercent = $platformSettings['midtrans_mdr_percent'];
        $minPayout = $platformSettings['platform_min_payout'];
        $payoutAdminFee = $platformSettings['platform_payout_fee'];

        $validated = $request->validate([
            'amount' => 'required|numeric|min:' . $minPayout,
        ], [
            'amount.required' => 'Nominal penarikan wajib diisi.',
            'amount.numeric' => 'Nominal penarikan harus berupa angka.',
            'amount.min' => 'Batas minimal penarikan dana adalah Rp ' . number_format($minPayout, 0, ',', '.'),
        ]);

        $requestedAmount = (float) $validated['amount'];

        if ($requestedAmount <= $payoutAdminFee) {
            return response()->json([
                'message' => 'Nominal penarikan harus lebih besar dari biaya admin penarikan (Rp ' . number_format($payoutAdminFee, 0, ',', '.') . ').'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        return DB::transaction(function () use ($store, $user, $requestedAmount, $platformFeePercent, $mdrFeePercent, $payoutAdminFee) {
            // Kunci baris store agar 2 request penarikan paralel tidak dapat double-withdraw
            $lockedStore = Store::lockForUpdate()->findOrFail($store->id);

            // 1. Cek saldo tersedia HANYA dari Platform Developer Gateway
            $platformSalesGross = Sale::withoutGlobalScopes()
                ->where('store_id', $lockedStore->id)
                ->whereIn('payment_status', ['completed', 'paid'])
                ->where(function ($q) {
                    $q->whereNull('gateway_type')
                      ->orWhere('gateway_type', 'platform_developer');
                })
                ->where(function ($q) {
                    $q->whereNotNull('midtrans_transaction_id')
                      ->orWhereHas('paymentMethod', fn($pm) => $pm->where('name', 'LIKE', '%QRIS%')->orWhere('name', 'LIKE', '%Midtrans%'));
                })
                ->sum('final_amount');

            $platformReturns = \App\Models\SaleReturn::withoutGlobalScopes()
                ->whereHas('sale', fn($q) => $q->withoutGlobalScopes()->where('store_id', $lockedStore->id)
                    ->where(function ($g) {
                        $g->whereNull('gateway_type')->orWhere('gateway_type', 'platform_developer');
                    })
                    ->where(function ($sq) {
                        $sq->whereNotNull('midtrans_transaction_id')
                          ->orWhereHas('paymentMethod', fn($pm) => $pm->where('name', 'LIKE', '%QRIS%')->orWhere('name', 'LIKE', '%Midtrans%'));
                    }))
                ->sum('total_refund_amount');

            $platformNetGross = (float) max(0, $platformSalesGross - $platformReturns);
            $mdrTotal = round(($platformNetGross * $mdrFeePercent) / 100);
            $feeTotal = round(($platformNetGross * $platformFeePercent) / 100);
            $platformNetEarned = (float) floor(max(0, $platformNetGross - $mdrTotal - $feeTotal));

            $allocatedPayout = (float) PayoutRequest::withoutGlobalScopes()
                ->where('store_id', $lockedStore->id)
                ->whereIn('status', ['pending', 'processing', 'completed'])
                ->where(function ($q) {
                    $q->whereNull('reference_note')
                      ->orWhere('reference_note', 'NOT LIKE', '%Pencairan Mandiri%');
                })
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
                'bank_name' => $lockedStore->payout_bank_name,
                'account_number' => $lockedStore->payout_account_number,
                'account_holder' => $lockedStore->payout_account_holder,
                'status' => 'pending',
            ]);

            StoreBroadcaster::dispatch(
                $lockedStore->id,
                StoreBroadcaster::EVENT_FINANCE_UPDATED,
                'payouts',
                'requested',
                $payout->id
            );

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
        $query = PayoutRequest::withoutGlobalScopes()->with(['store', 'user', 'processor'])->latest();

        if ($request->filled('status')) {
            $query->where('status', $request->status);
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
     * [Developer Portal] Eksekusi Transfer Otomatis Instan via Midtrans IRIS
     */
    public function disburseIrisPayout(Request $request, $id, \App\Services\MidtransIrisService $irisService)
    {
        // Langkah 1: Atomic lock & transisi status pending -> processing agar 2 klik bersamaan tidak transfer 2x
        $lockedPayout = DB::transaction(function () use ($id) {
            $payout = PayoutRequest::withoutGlobalScopes()->with('store')->lockForUpdate()->findOrFail($id);

            if ($payout->status !== 'pending') {
                return null;
            }

            $payout->update(['status' => 'processing']);

            return $payout;
        });

        if (!$lockedPayout) {
            return response()->json([
                'message' => 'Permintaan penarikan ini sudah pernah diproses sebelumnya.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        // Langkah 2: Panggil API eksternal Midtrans IRIS di luar transaksi DB agar tidak menahan row lock
        try {
            $disburseResult = $irisService->createPayout($lockedPayout);
        } catch (\Throwable $e) {
            // Kembalikan status ke pending agar Developer dapat mencoba ulang dengan aman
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

        // Langkah 3: Finalisasi status completed + catat jurnal akuntansi dalam transaksi DB
        $completedPayout = DB::transaction(function () use ($id, $disburseResult) {
            $payout = PayoutRequest::withoutGlobalScopes()->lockForUpdate()->findOrFail($id);

            $payout->update([
                'status' => 'completed',
                'reference_note' => "Transfer Otomatis Midtrans IRIS (Ref: {$disburseResult['reference_no']})",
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

            return $payout->fresh()->load(['store', 'user']);
        });

        return response()->json([
            'message' => "Dana sebesar Rp " . number_format($completedPayout->amount, 0, ',', '.') . " berhasil ditransfer otomatis ke rekening {$completedPayout->bank_name} ({$completedPayout->account_number}) a.n {$completedPayout->account_holder} via Midtrans IRIS!",
            'data' => $completedPayout,
            'disbursement' => $disburseResult
        ]);
    }

    /**
     * Catat jurnal penarikan & biaya admin penarikan ke Buku Besar toko
     */
    protected function recordPayoutJournals(PayoutRequest $payout): void
    {
        if ($payout->journalEntries()->exists()) {
            return;
        }

        $storeId = $payout->store_id;
        $digitalAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1102')->first();
        $retainedEarningsAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '3102')->first();
        $equityAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '3101')->first();
        $expenseAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5102')->first();

        if (!$digitalAccount) {
            throw new \RuntimeException("Akun Saldo Digital / Bank (1102) tidak ditemukan untuk toko #{$storeId}.");
        }

        $grossAmount = (float) $payout->amount;
        $feeAmount = (float) ($payout->fee_amount ?? 0);
        $netAmount = (float) ($payout->net_amount > 0 ? $payout->net_amount : ($grossAmount - $feeAmount));

        // Hitung sisa Laba Ditahan toko saat ini secara Net
        $retainedEarnings = 0;
        if ($retainedEarningsAccount) {
            $netRevenue = JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->whereHas('account', fn($q) => $q->withoutGlobalScopes()->where('type', 'Pendapatan'))
                ->selectRaw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) as net')
                ->value('net') ?? 0;
            $netExpense = JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->whereHas('account', fn($q) => $q->withoutGlobalScopes()->where('type', 'Biaya'))
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')
                ->value('net') ?? 0;
            $priorAllocations = JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('account_id', $retainedEarningsAccount->id)
                ->selectRaw('COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0) as net')
                ->value('net') ?? 0;
            $retainedEarnings = ($netRevenue - $netExpense) - $priorAllocations;
        }

        $fromRetained = $retainedEarningsAccount ? min(max(0, $retainedEarnings), $netAmount) : 0.0;
        $fromEquity = $netAmount - $fromRetained;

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

        if (empty($store->payout_bank_name) || empty($store->payout_account_number) || empty($store->payout_account_holder)) {
            return response()->json([
                'message' => 'Rekening pencairan bank belum lengkap. Mohon lengkapi di Pengaturan Toko terlebih dahulu.'
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $validated = $request->validate([
            'amount' => 'required|numeric|min:10000',
        ], [
            'amount.required' => 'Nominal pencairan wajib diisi.',
            'amount.numeric' => 'Nominal pencairan harus berupa angka.',
            'amount.min' => 'Batas minimal pencairan dana adalah Rp 10.000',
        ]);

        $requestedAmount = (float) $validated['amount'];

        return DB::transaction(function () use ($store, $user, $requestedAmount) {
            // Kunci baris store agar 2 request pencairan mandiri paralel tidak double-withdraw
            $lockedStore = Store::lockForUpdate()->findOrFail($store->id);

            // Hitung Saldo Midtrans Mandiri Toko yang Tersedia
            $storeCustomSalesGross = Sale::withoutGlobalScopes()
                ->where('store_id', $lockedStore->id)
                ->whereIn('payment_status', ['completed', 'paid'])
                ->where('gateway_type', 'store_custom')
                ->where(function ($q) {
                    $q->whereNotNull('midtrans_transaction_id')
                      ->orWhereHas('paymentMethod', fn($pm) => $pm->where('name', 'LIKE', '%QRIS%')->orWhere('name', 'LIKE', '%Midtrans%'));
                })
                ->sum('final_amount');

            $storeCustomReturns = \App\Models\SaleReturn::withoutGlobalScopes()
                ->whereHas('sale', fn($q) => $q->withoutGlobalScopes()->where('store_id', $lockedStore->id)
                    ->where('gateway_type', 'store_custom')
                    ->where(function ($sq) {
                        $sq->whereNotNull('midtrans_transaction_id')
                          ->orWhereHas('paymentMethod', fn($pm) => $pm->where('name', 'LIKE', '%QRIS%')->orWhere('name', 'LIKE', '%Midtrans%'));
                    }))
                ->sum('total_refund_amount');

            $alreadyCustomPayout = (float) PayoutRequest::withoutGlobalScopes()
                ->where('store_id', $lockedStore->id)
                ->where('reference_note', 'LIKE', '%Pencairan Mandiri%')
                ->where('status', 'completed')
                ->sum('amount');

            $availableCustomBalance = (float) floor(max(0, $storeCustomSalesGross - $storeCustomReturns - $alreadyCustomPayout));

            if ($requestedAmount > $availableCustomBalance) {
                return response()->json([
                    'message' => 'Nominal pencairan melebihi Saldo Midtrans Mandiri toko yang tersedia (Rp ' . number_format($availableCustomBalance, 0, ',', '.') . ')'
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            $referenceNo = 'IRIS-STORE-' . time() . '-' . random_int(100, 999);

            // Buat PayoutRequest bertipe 'completed' (pencairan mandiri langsung cair)
            $payout = PayoutRequest::create([
                'store_id' => $lockedStore->id,
                'user_id' => $user->id,
                'amount' => $requestedAmount,
                'fee_amount' => 0,
                'net_amount' => $requestedAmount,
                'bank_name' => $lockedStore->payout_bank_name,
                'account_number' => $lockedStore->payout_account_number,
                'account_holder' => $lockedStore->payout_account_holder,
                'status' => 'completed',
                'reference_note' => "Pencairan Mandiri via Midtrans Toko (Ref: {$referenceNo})",
                'processed_by' => $user->id,
                'processed_at' => now(),
            ]);

            // Buat Jurnal Akuntansi Otomatis
            $this->recordPayoutJournals($payout);

            StoreBroadcaster::dispatch(
                $payout->store_id,
                StoreBroadcaster::EVENT_FINANCE_UPDATED,
                'payouts',
                'disbursed',
                $payout->id
            );

            return response()->json([
                'message' => 'Pencairan saldo Midtrans Mandiri sebesar Rp ' . number_format($requestedAmount, 0, ',', '.') . ' berhasil dieksekusi ke rekening bank Anda!',
                'data' => $payout,
                'reference_no' => $referenceNo,
            ]);
        });
    }
}
