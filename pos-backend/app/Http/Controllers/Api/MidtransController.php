<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Sale;
use App\Models\Product;
use App\Models\StockMovement;
use App\Services\MidtransService;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class MidtransController extends Controller
{
    /**
     * Webhook Callback handler from Midtrans
     */
    public function handleCallback(Request $request, MidtransService $midtransService)
    {
        $payload = $request->all();
        Log::info('Midtrans Webhook Received: ', $payload);

        $orderId = $payload['order_id'] ?? null;
        $statusCode = $payload['status_code'] ?? null;
        $grossAmount = $payload['gross_amount'] ?? null;
        $signatureKey = $payload['signature_key'] ?? null;
        $transactionStatus = $payload['transaction_status'] ?? null;
        $paymentType = $payload['payment_type'] ?? 'qris';
        $fraudStatus = $payload['fraud_status'] ?? null;
        $transactionId = $payload['transaction_id'] ?? null;

        if (!$orderId || !$statusCode || !$grossAmount || !$signatureKey) {
            return response()->json(['message' => 'Invalid webhook payload'], 400);
        }

        // 1. Cari transaksi Sale terkait terlebih dahulu agar tahu toko pemilik transaksi
        $sale = Sale::where('midtrans_order_id', $orderId)->first();

        if (!$sale) {
            // Coba ekstrak ID dari prefix POS-{id}-{timestamp}
            if (preg_match('/^POS-(\d+)-/', $orderId, $matches)) {
                $sale = Sale::find($matches[1]);
            }
        }

        if (!$sale) {
            Log::error("Midtrans Callback: Sale not found for Order ID {$orderId}");
            return response()->json(['message' => 'Sale not found'], 404);
        }

        // Terapkan server key toko yang sesuai untuk verifikasi signature
        $midtransService->forStore($sale->store_id);

        // 2. Verifikasi Keamanan Signature Hash
        if (!$midtransService->verifySignature($orderId, $statusCode, $grossAmount, $signatureKey)) {
            Log::warning('Midtrans Webhook Signature Mismatch: ' . json_encode($payload));
            return response()->json(['message' => 'Invalid signature hash'], 403);
        }

        // 3. Proses Status Pembayaran
        $broadcastEvents = [];
        DB::transaction(function () use ($sale, $transactionStatus, $paymentType, $fraudStatus, $transactionId, $orderId, &$broadcastEvents) {
            $lockedSale = Sale::lockForUpdate()->find($sale->id);

            $isSuccess = false;
            if ($transactionStatus === 'capture') {
                $isSuccess = ($fraudStatus === 'accept');
            } elseif ($transactionStatus === 'settlement') {
                $isSuccess = true;
            }

            if ($isSuccess) {
                if ($lockedSale->payment_status !== 'paid') {
                    $lockedSale->payment_status = 'paid';
                    $lockedSale->midtrans_transaction_id = $transactionId;
                    $lockedSale->midtrans_payment_type = $paymentType;
                    $lockedSale->save();

                    // 1. Potong stok produk & catat mutasi keluar saat pembayaran QRIS lunas
                    $this->deductStock($lockedSale);

                    // 2. Buat Jurnal Akuntansi Non-Tunai ke Akun Bank (1102) jika belum ada
                    $this->createAccountingJournals($lockedSale);

                    $broadcastEvents = [
                        [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'paid', $lockedSale->id],
                        [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_deducted', $lockedSale->id],
                        [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'paid', $lockedSale->id],
                    ];
                }
            } elseif (in_array($transactionStatus, ['cancel', 'deny', 'expire'])) {
                if ($lockedSale->payment_status !== 'paid' && $lockedSale->payment_status !== 'expired') {
                    $lockedSale->payment_status = 'expired';
                    $lockedSale->save();

                    $broadcastEvents[] = [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'expired', $lockedSale->id];

                    // Kembalikan stok produk HANYA jika sebelumnya sempat terpotong
                    $hadStockMoved = \App\Models\StockMovement::where('sourceable_id', $lockedSale->id)
                        ->where('sourceable_type', Sale::class)
                        ->where('movement_type', 'OUT')
                        ->exists();

                    if ($hadStockMoved) {
                        foreach ($lockedSale->details()->with('product')->get() as $detail) {
                            if ($detail->product) {
                                $detail->product->increment('stock', $detail->quantity);
                                \App\Models\StockMovement::create([
                                    'stockable_id' => $detail->product_id,
                                    'stockable_type' => \App\Models\Product::class,
                                    'movement_type' => 'IN',
                                    'quantity' => $detail->quantity,
                                    'sourceable_id' => $lockedSale->id,
                                    'sourceable_type' => Sale::class,
                                ]);
                            }
                        }
                        $broadcastEvents[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_restored', $lockedSale->id];
                    }
                }
            } elseif ($transactionStatus === 'pending') {
                if ($lockedSale->payment_status !== 'paid') {
                    $lockedSale->payment_status = 'pending';
                    $lockedSale->midtrans_transaction_id = $transactionId;
                    $lockedSale->midtrans_payment_type = $paymentType;
                    $lockedSale->save();
                }
            }
        });

        if (!empty($broadcastEvents)) {
            StoreBroadcaster::dispatchMany($sale->store_id, $broadcastEvents);
        }

        return response()->json(['status' => 'success', 'message' => 'Payment status updated']);
    }

    /**
     * Check transaction status for live polling from frontend
     */
    public function checkStatus(Sale $sale, MidtransService $midtransService)
    {
        // 1. Jika sudah lunas, kedaluwarsa, atau dibatalkan, langsung kembalikan status DB lokal (cepat < 2ms)
        if (in_array($sale->payment_status, ['paid', 'expired', 'cancelled'])) {
            return response()->json([
                'status' => $sale->payment_status,
                'sale' => $sale->load(['details.product', 'paymentMethod']),
            ]);
        }

        // 2. Jika transaksi demo / token demo, tidak perlu panggil API eksternal Midtrans
        $isDemo = (!empty($sale->midtrans_snap_token) && str_starts_with($sale->midtrans_snap_token, 'DEMO-'))
            || (!empty($sale->midtrans_order_id) && str_starts_with($sale->midtrans_order_id, 'DEMO-'));

        if ($isDemo) {
            return response()->json([
                'status' => $sale->payment_status,
                'sale' => $sale->load(['details.product', 'paymentMethod']),
            ]);
        }

        // 3. Hanya hubungi API Midtrans untuk transaksi real yang masih pending
        if ($sale->midtrans_order_id) {
            $midtransService->forStore($sale->store_id);
            $midtransStatus = $midtransService->checkStatus($sale->midtrans_order_id);

            if ($midtransStatus) {
                $transactionStatus = $midtransStatus['transaction_status'] ?? null;
                $fraudStatus = $midtransStatus['fraud_status'] ?? null;
                $paymentType = $midtransStatus['payment_type'] ?? 'qris';
                $transactionId = $midtransStatus['transaction_id'] ?? null;

                $isSuccess = false;
                if ($transactionStatus === 'capture') {
                    $isSuccess = ($fraudStatus === 'accept');
                } elseif ($transactionStatus === 'settlement') {
                    $isSuccess = true;
                }

                if ($isSuccess && $sale->payment_status !== 'paid') {
                    DB::transaction(function () use ($sale, $transactionId, $paymentType) {
                        $lockedSale = Sale::lockForUpdate()->find($sale->id);
                        $lockedSale->payment_status = 'paid';
                        $lockedSale->midtrans_transaction_id = $transactionId;
                        $lockedSale->midtrans_payment_type = $paymentType;
                        $lockedSale->save();

                        // Potong stok produk & catat mutasi keluar saat pembayaran QRIS lunas
                        $this->deductStock($lockedSale);

                        $this->createAccountingJournals($lockedSale);
                    });

                    $sale->refresh();

                    StoreBroadcaster::dispatchMany($sale->store_id, [
                        [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'paid', $sale->id],
                        [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_deducted', $sale->id],
                        [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'paid', $sale->id],
                    ]);
                } elseif (in_array($transactionStatus, ['cancel', 'deny', 'expire']) && $sale->payment_status !== 'paid' && $sale->payment_status !== 'expired') {
                    $restoredStock = false;
                    DB::transaction(function () use ($sale, &$restoredStock) {
                        $lockedSale = Sale::lockForUpdate()->find($sale->id);
                        $lockedSale->payment_status = 'expired';
                        $lockedSale->save();

                        // Kembalikan stok produk HANYA jika sebelumnya sempat terpotong
                        $hadStockMoved = \App\Models\StockMovement::where('sourceable_id', $lockedSale->id)
                            ->where('sourceable_type', Sale::class)
                            ->where('movement_type', 'OUT')
                            ->exists();

                        if ($hadStockMoved) {
                            $restoredStock = true;
                            foreach ($lockedSale->details()->with('product')->get() as $detail) {
                                if ($detail->product) {
                                    $detail->product->increment('stock', $detail->quantity);
                                    \App\Models\StockMovement::create([
                                        'stockable_id' => $detail->product_id,
                                        'stockable_type' => \App\Models\Product::class,
                                        'movement_type' => 'IN',
                                        'quantity' => $detail->quantity,
                                        'sourceable_id' => $lockedSale->id,
                                        'sourceable_type' => Sale::class,
                                    ]);
                                }
                            }
                        }
                    });
                    $sale->refresh();

                    $events = [[StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'expired', $sale->id]];
                    if ($restoredStock) {
                        $events[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_restored', $sale->id];
                    }
                    StoreBroadcaster::dispatchMany($sale->store_id, $events);
                }
            }
        }

        return response()->json([
            'status' => $sale->payment_status,
            'sale' => $sale->load(['details.product', 'paymentMethod']),
        ]);
    }

    /**
     * Simulate successful QRIS payment in Sandbox / Demo mode
     */
    public function simulateMockPayment(Sale $sale)
    {
        if (!app()->environment('local', 'testing')) {
            abort(403, 'Simulasi pembayaran hanya tersedia di lingkungan development/testing.');
        }

        // Transaksi asli Midtrans (bukan DEMO) tidak boleh dipaksa lunas dengan simulasi
        if (!empty($sale->midtrans_snap_token) && !str_starts_with($sale->midtrans_snap_token, 'DEMO-')) {
            abort(403, 'Simulasi pembayaran hanya berlaku untuk transaksi demo/sandbox.');
        }

        return DB::transaction(function () use ($sale) {
            $lockedSale = Sale::lockForUpdate()->find($sale->id);

            // Jika transaksi sudah kedaluwarsa atau dibatalkan, tolak perubahan status menjadi paid
            if (in_array($lockedSale->payment_status, ['expired', 'cancelled'])) {
                return response()->json([
                    'status' => $lockedSale->payment_status,
                    'message' => 'Transaksi sudah kedaluwarsa atau dibatalkan.',
                    'sale' => $lockedSale->load(['details.product', 'paymentMethod']),
                ], 422);
            }

            if ($lockedSale->payment_status !== 'paid') {
                $lockedSale->payment_status = 'paid';
                $lockedSale->midtrans_transaction_id = 'TRX-DEMO-' . time();
                $lockedSale->midtrans_payment_type = 'qris';
                $lockedSale->save();

                // Potong stok produk & catat mutasi keluar saat simulasi QRIS lunas
                $this->deductStock($lockedSale);

                $this->createAccountingJournals($lockedSale);

                StoreBroadcaster::dispatchMany($lockedSale->store_id, [
                    [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'paid', $lockedSale->id],
                    [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_deducted', $lockedSale->id],
                    [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'paid', $lockedSale->id],
                ]);
            }

            return response()->json([
                'status' => 'paid',
                'message' => 'Simulasi pembayaran QRIS berhasil!',
                'sale' => $lockedSale->fresh()->load(['details.product', 'paymentMethod']),
            ]);
        });
    }

    /**
     * Helper to create double-entry journal entries for Midtrans non-cash sales
     */
    protected function createAccountingJournals(Sale $sale): void
    {
        // Hindari duplikasi jurnal
        if ($sale->journalEntries()->exists()) {
            return;
        }

        $storeId = $sale->store_id;

        // Ambil akun yang tepat khusus untuk toko ini (bahkan saat request webhook tanpa Auth)
        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1102')->first() 
            ?? Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1101')->firstOrFail();
        $revenueAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '4101')->firstOrFail();
        $discountAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5103')->firstOrFail();
        $taxAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '2102')->firstOrFail();
        $cogsAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5101')->firstOrFail();
        $stockAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1103')->firstOrFail();

        $grossRevenue = $sale->total_amount - $sale->tax_amount;
        $totalCost = 0;

        foreach ($sale->details as $detail) {
            $product = $detail->product;
            $totalCost += ($product ? $product->cost : 0) * $detail->quantity;
        }

        // 1. Debit Bank/Midtrans (1102)
        JournalEntry::create([
            'store_id' => $storeId,
            'account_id' => $bankAccount->id,
            'date' => now(),
            'debit' => $sale->final_amount,
            'credit' => 0,
            'description' => "Penjualan QRIS/Midtrans #{$sale->id}",
            'journalable_id' => $sale->id,
            'journalable_type' => Sale::class
        ]);

        // 2. Debit Diskon jika ada
        if ($sale->discount_amount > 0) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $discountAccount->id,
                'date' => now(),
                'debit' => $sale->discount_amount,
                'credit' => 0,
                'description' => "Diskon Penjualan #{$sale->id}",
                'journalable_id' => $sale->id,
                'journalable_type' => Sale::class
            ]);
        }

        // 3. Kredit Pendapatan Penjualan
        JournalEntry::create([
            'store_id' => $storeId,
            'account_id' => $revenueAccount->id,
            'date' => now(),
            'debit' => 0,
            'credit' => $grossRevenue,
            'description' => "Penjualan QRIS/Midtrans #{$sale->id}",
            'journalable_id' => $sale->id,
            'journalable_type' => Sale::class
        ]);

        // 4. Kredit PPN
        if ($sale->tax_amount > 0) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $taxAccount->id,
                'date' => now(),
                'debit' => 0,
                'credit' => $sale->tax_amount,
                'description' => "PPN Penjualan #{$sale->id}",
                'journalable_id' => $sale->id,
                'journalable_type' => Sale::class
            ]);
        }

        // 5. HPP & Persediaan
        if ($totalCost > 0) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $cogsAccount->id,
                'date' => now(),
                'debit' => $totalCost,
                'credit' => 0,
                'description' => "HPP Penjualan #{$sale->id}",
                'journalable_id' => $sale->id,
                'journalable_type' => Sale::class
            ]);

            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $stockAccount->id,
                'date' => now(),
                'debit' => 0,
                'credit' => $totalCost,
                'description' => "HPP Penjualan #{$sale->id}",
                'journalable_id' => $sale->id,
                'journalable_type' => Sale::class
            ]);
        }
    }

    /**
     * Potong stok produk & catat mutasi stok saat pembayaran QRIS/Midtrans berhasil (LUNAS)
     */
    protected function deductStock(Sale $sale): void
    {
        // Cegah pemotongan ganda jika stok sudah pernah dipotong untuk transaksi ini
        $alreadyMoved = \App\Models\StockMovement::where('sourceable_id', $sale->id)
            ->where('sourceable_type', Sale::class)
            ->where('movement_type', 'OUT')
            ->exists();

        if ($alreadyMoved) {
            return;
        }

        foreach ($sale->details()->with('product')->get() as $detail) {
            if ($detail->product) {
                $detail->product->decrement('stock', $detail->quantity);
                \App\Models\StockMovement::create([
                    'stockable_id' => $detail->product_id,
                    'stockable_type' => \App\Models\Product::class,
                    'movement_type' => 'OUT',
                    'quantity' => $detail->quantity,
                    'sourceable_id' => $sale->id,
                    'sourceable_type' => Sale::class,
                ]);
            }
        }
    }

    /**
     * Batalkan transaksi QRIS yang masih berstatus pending oleh kasir
     */
    public function cancelPendingPayment(Sale $sale)
    {
        if ($sale->payment_status === 'paid') {
            return response()->json(['message' => 'Transaksi yang sudah lunas tidak dapat dibatalkan.'], 422);
        }

        $restoredStock = false;
        DB::transaction(function () use ($sale, &$restoredStock) {
            $lockedSale = Sale::lockForUpdate()->find($sale->id);
            if ($lockedSale->payment_status !== 'paid') {
                $lockedSale->payment_status = 'cancelled';
                $lockedSale->save();

                // Kembalikan stok JIKA sebelumnya sempat terpotong
                $hadStockMoved = \App\Models\StockMovement::where('sourceable_id', $lockedSale->id)
                    ->where('sourceable_type', Sale::class)
                    ->where('movement_type', 'OUT')
                    ->exists();

                if ($hadStockMoved) {
                    $restoredStock = true;
                    foreach ($lockedSale->details()->with('product')->get() as $detail) {
                        if ($detail->product) {
                            $detail->product->increment('stock', $detail->quantity);
                            \App\Models\StockMovement::create([
                                'stockable_id' => $detail->product_id,
                                'stockable_type' => \App\Models\Product::class,
                                'movement_type' => 'IN',
                                'quantity' => $detail->quantity,
                                'sourceable_id' => $lockedSale->id,
                                'sourceable_type' => Sale::class,
                            ]);
                        }
                    }
                }
            }
        });

        $cancelEvents = [[StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'cancelled', $sale->id]];
        if ($restoredStock) {
            $cancelEvents[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_restored', $sale->id];
        }
        StoreBroadcaster::dispatchMany($sale->store_id, $cancelEvents);

        return response()->json([
            'status' => 'cancelled',
            'message' => 'Transaksi QRIS berhasil dibatalkan.'
        ]);
    }
}
