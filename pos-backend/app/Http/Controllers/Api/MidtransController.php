<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Sale;
use App\Models\Product;
use App\Models\Setting;
use App\Models\StockMovement;
use App\Services\MidtransService;
use App\Services\PlatformFeeCalculator;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class MidtransController extends Controller
{
    /**
     * Bandingkan gross_amount Midtrans dengan final_amount transaksi setelah keduanya dibulatkan ke rupiah penuh.
     */
    protected function isGrossAmountMatching($grossAmount, $saleFinalAmount): bool
    {
        if (!is_numeric($grossAmount) || !is_numeric($saleFinalAmount)) {
            return false;
        }

        return (int) round((float) $grossAmount, 0, PHP_ROUND_HALF_UP)
            === (int) round((float) $saleFinalAmount, 0, PHP_ROUND_HALF_UP);
    }
    /**
     * Webhook Callback handler from Midtrans
     */
    public function handleCallback(Request $request, MidtransService $midtransService)
    {
        $payload = $request->all();

        $orderId = $payload['order_id'] ?? null;
        $statusCode = $payload['status_code'] ?? null;
        $grossAmount = $payload['gross_amount'] ?? null;
        $signatureKey = $payload['signature_key'] ?? null;
        $transactionStatus = $payload['transaction_status'] ?? null;
        $paymentType = $payload['payment_type'] ?? 'qris';
        $fraudStatus = $payload['fraud_status'] ?? null;
        $transactionId = $payload['transaction_id'] ?? null;

        // Jangan log seluruh payload sebelum signature terverifikasi (cukup order_id + status)
        Log::info('Midtrans Webhook Received', [
            'order_id' => $orderId,
            'transaction_status' => $transactionStatus,
        ]);

        if (!$orderId || !$statusCode || !isset($payload['gross_amount']) || $payload['gross_amount'] === '' || !$signatureKey) {
            return response()->json(['message' => 'Invalid webhook payload'], 400);
        }

        // 1. Cari transaksi Sale HANYA dengan kecocokan persis midtrans_order_id (tanpa fallback regex)
        $sale = Sale::withoutGlobalScopes()->where('midtrans_order_id', (string) $orderId)->first();

        if (!$sale || $sale->midtrans_order_id !== (string) $orderId) {
            Log::warning("Midtrans Callback: Sale not found or order_id mismatch for Order ID {$orderId}");
            return response()->json(['message' => 'Sale not found'], 404);
        }

        // Terapkan server key sesuai gateway_type transaksi Sale (platform_developer -> global, store_custom -> toko)
        $midtransService->forSale($sale);

        // 2. Verifikasi Keamanan Signature Hash
        if (!$midtransService->verifySignature((string) $orderId, (string) $statusCode, (string) $grossAmount, (string) $signatureKey)) {
            Log::warning('Midtrans Webhook Signature Mismatch', [
                'sale_id' => $sale->id,
                'store_id' => $sale->store_id,
                'gateway_type' => $sale->gateway_type,
                'order_id' => $orderId,
                'transaction_status' => $transactionStatus,
            ]);
            return response()->json(['message' => 'Invalid signature hash'], 403);
        }

        // 2b. Untuk penjualan platform_developer (atau null/legacy), konfirmasi ke Status API Midtrans
        // sebelum menandai transaksi menjadi paid.
        $incomingIsSuccess = ($transactionStatus === 'settlement')
            || ($transactionStatus === 'capture' && $fraudStatus === 'accept');
        $isPlatformSale = ($sale->gateway_type ?? 'platform_developer') !== 'store_custom';

        if (
            $isPlatformSale
            && $incomingIsSuccess
            && !in_array($sale->payment_status, ['paid', 'cancelled', 'expired', 'needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)
        ) {
            // Validasi cepat gross_amount payload sebelum memanggil API eksternal
            if (!$this->isGrossAmountMatching($grossAmount, $sale->final_amount)) {
                Log::warning('Midtrans Webhook gross_amount mismatch rejected before status confirmation', [
                    'sale_id' => $sale->id,
                    'store_id' => $sale->store_id,
                    'order_id' => $orderId,
                    'webhook_gross_amount' => $grossAmount,
                    'sale_final_amount' => $sale->final_amount,
                ]);
                return response()->json([
                    'message' => 'Nominal gross_amount tidak sesuai dengan total transaksi.',
                ], 422);
            }

            $remoteCheck = $midtransService->checkStatusDetailed((string) $orderId);
            if (!empty($remoteCheck['not_found'])) {
                Log::warning('Midtrans Status API returned 404 Not Found during platform webhook verification; rejecting 422', [
                    'sale_id' => $sale->id,
                    'store_id' => $sale->store_id,
                    'order_id' => $orderId,
                ]);
                return response()->json([
                    'message' => 'Transaksi tidak ditemukan pada Midtrans Status API.',
                ], 422);
            }

            $remoteStatus = !empty($remoteCheck['ok']) ? $remoteCheck['data'] : null;
            if ($remoteStatus === null) {
                Log::warning('Midtrans Status API unreachable during platform webhook verification; returning 503 for retry', [
                    'sale_id' => $sale->id,
                    'store_id' => $sale->store_id,
                    'order_id' => $orderId,
                    'http_status' => $remoteCheck['http_status'] ?? 0,
                ]);
                return response()->json([
                    'message' => 'Gagal mengonfirmasi status pembayaran ke Midtrans. Silakan coba lagi.',
                ], 503);
            }

            $remoteTxStatus = $remoteStatus['transaction_status'] ?? null;
            $remoteFraudStatus = $remoteStatus['fraud_status'] ?? null;
            $remoteGrossAmount = $remoteStatus['gross_amount'] ?? null;

            $remoteIsSuccess = ($remoteTxStatus === 'settlement')
                || ($remoteTxStatus === 'capture' && $remoteFraudStatus === 'accept');
            $remoteGrossValid = $this->isGrossAmountMatching($remoteGrossAmount, $sale->final_amount);

            if (!$remoteIsSuccess || !$remoteGrossValid) {
                Log::warning('Midtrans Status API confirmation mismatch; rejecting platform settlement', [
                    'sale_id' => $sale->id,
                    'store_id' => $sale->store_id,
                    'order_id' => $orderId,
                    'remote_transaction_status' => $remoteTxStatus,
                    'remote_fraud_status' => $remoteFraudStatus,
                    'remote_gross_amount' => $remoteGrossAmount,
                    'sale_final_amount' => $sale->final_amount,
                ]);
                return response()->json([
                    'message' => 'Status atau nominal transaksi tidak terkonfirmasi oleh Midtrans Status API.',
                ], 422);
            }
        }

        // 3. Proses Status Pembayaran + Validasi gross_amount
        $broadcastEvents = [];
        $amountMismatch = false;

        DB::transaction(function () use (
            $sale,
            $payload,
            $orderId,
            $grossAmount,
            $transactionStatus,
            $paymentType,
            $fraudStatus,
            $transactionId,
            &$broadcastEvents,
            &$amountMismatch
        ) {
            $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->find($sale->id);
            if (!$lockedSale) {
                return;
            }

            // Validasi kecocokan nominal gross_amount terhadap final_amount transaksi (integer rupiah)
            if (
                !isset($payload['gross_amount'])
                || !$this->isGrossAmountMatching($payload['gross_amount'], $lockedSale->final_amount)
            ) {
                Log::warning('Midtrans Webhook gross_amount mismatch rejected', [
                    'sale_id' => $lockedSale->id,
                    'store_id' => $lockedSale->store_id,
                    'order_id' => $orderId,
                    'webhook_gross_amount' => $payload['gross_amount'] ?? null,
                    'sale_final_amount' => $lockedSale->final_amount,
                    'transaction_status' => $transactionStatus,
                ]);
                $amountMismatch = true;
                return;
            }

            // Tangani status refund, partial_refund, chargeback secara eksplisit dengan jurnal pembalik & stok idempoten
            if (in_array($transactionStatus, ['refund', 'partial_refund', 'chargeback', 'partial_chargeback'], true)) {
                $actionTag = $this->handleGatewayRefundOrChargeback(
                    $lockedSale,
                    (string) $transactionStatus,
                    $transactionId ? (string) $transactionId : null,
                    $paymentType ? (string) $paymentType : null,
                    $payload
                );

                $broadcastEvents[] = [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', $actionTag, $lockedSale->id];
                $broadcastEvents[] = [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', $actionTag, $lockedSale->id];
                if ($transactionStatus === 'refund') {
                    $broadcastEvents[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_refunded', $lockedSale->id];
                }
                return;
            }

            $isSuccess = false;
            if ($transactionStatus === 'capture') {
                $isSuccess = ($fraudStatus === 'accept');
            } elseif ($transactionStatus === 'settlement') {
                $isSuccess = true;
            }

            if ($isSuccess) {
                if ($lockedSale->payment_status === 'paid') {
                    return;
                }

                // Late settlement setelah cancel/expire -> WAJIB flag needs_reconciliation & log critical (jangan abaikan & jangan potong stok diam-diam)
                if (in_array($lockedSale->payment_status, ['cancelled', 'expired'], true)) {
                    Log::critical('[LATE_SETTLEMENT_AFTER_CANCEL] Midtrans mengirim settlement/capture untuk transaksi yang sudah dibatalkan/kedaluwarsa.', [
                        'sale_id' => $lockedSale->id,
                        'store_id' => $lockedSale->store_id,
                        'order_id' => $orderId,
                        'transaction_id' => $transactionId,
                        'transaction_status' => $transactionStatus,
                        'previous_payment_status' => $lockedSale->payment_status,
                        'gross_amount' => $grossAmount,
                        'payment_type' => $paymentType,
                    ]);

                    $lockedSale->payment_status = 'needs_reconciliation';
                    if ($transactionId) {
                        $lockedSale->midtrans_transaction_id = $transactionId;
                    }
                    if ($paymentType) {
                        $lockedSale->midtrans_payment_type = $paymentType;
                    }
                    $lockedSale->save();

                    $broadcastEvents[] = [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'needs_reconciliation', $lockedSale->id];
                    return;
                }

                // Jangan timpa status rekonsiliasi/refund/chargeback kembali menjadi paid
                if (in_array($lockedSale->payment_status, ['needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
                    Log::warning('Midtrans Webhook ignored settlement for terminal/reconciliation sale', [
                        'sale_id' => $lockedSale->id,
                        'current_payment_status' => $lockedSale->payment_status,
                        'order_id' => $orderId,
                        'transaction_id' => $transactionId,
                    ]);
                    return;
                }

                $lockedSale->payment_status = 'paid';
                $lockedSale->midtrans_transaction_id = $transactionId;
                $lockedSale->midtrans_payment_type = $paymentType;
                $lockedSale->save();

                // 1. Potong stok produk & catat mutasi keluar saat pembayaran QRIS lunas
                $this->deductStock($lockedSale);

                // 2. Buat Jurnal Akuntansi Non-Tunai ke Akun Bank (1102) + MDR/Fee (5102) jika ada
                $this->createAccountingJournals($lockedSale);

                $broadcastEvents = [
                    [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'paid', $lockedSale->id],
                    [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_deducted', $lockedSale->id],
                    [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'paid', $lockedSale->id],
                ];
            } elseif (in_array($transactionStatus, ['cancel', 'deny', 'expire'], true)) {
                if (!in_array($lockedSale->payment_status, ['paid', 'expired', 'cancelled', 'needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
                    $lockedSale->payment_status = 'expired';
                    $lockedSale->save();

                    $broadcastEvents[] = [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'expired', $lockedSale->id];

                    // Kembalikan stok produk HANYA jika sebelumnya sempat terpotong dan belum pernah direstorasi
                    if ($this->restoreStockIfDeducted($lockedSale)) {
                        $broadcastEvents[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_restored', $lockedSale->id];
                    }
                }
            } elseif ($transactionStatus === 'pending') {
                if (!in_array($lockedSale->payment_status, ['paid', 'expired', 'cancelled', 'needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
                    $lockedSale->payment_status = 'pending';
                    $lockedSale->midtrans_transaction_id = $transactionId;
                    $lockedSale->midtrans_payment_type = $paymentType;
                    $lockedSale->save();
                }
            }
        });

        if ($amountMismatch) {
            return response()->json([
                'message' => 'Nominal gross_amount tidak sesuai dengan total transaksi.',
            ], 422);
        }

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
        // 1. Jika sudah berstatus terminal/rekonsiliasi, langsung kembalikan status DB lokal (cepat < 2ms)
        if (in_array($sale->payment_status, ['paid', 'expired', 'cancelled', 'needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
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
            $midtransService->forSale($sale);
            $midtransStatus = $midtransService->checkStatus($sale->midtrans_order_id);

            if ($midtransStatus) {
                $transactionStatus = $midtransStatus['transaction_status'] ?? null;
                $fraudStatus = $midtransStatus['fraud_status'] ?? null;
                $paymentType = $midtransStatus['payment_type'] ?? 'qris';
                $transactionId = $midtransStatus['transaction_id'] ?? null;
                $remoteGrossAmount = $midtransStatus['gross_amount'] ?? null;
                $grossAmountValid = !array_key_exists('gross_amount', $midtransStatus)
                    ? false
                    : $this->isGrossAmountMatching($remoteGrossAmount, $sale->final_amount);

                if (in_array($transactionStatus, ['refund', 'partial_refund', 'chargeback', 'partial_chargeback'], true)) {
                    if (!$grossAmountValid) {
                        Log::warning('Midtrans checkStatus gross_amount mismatch rejected on refund/chargeback', [
                            'sale_id' => $sale->id,
                            'store_id' => $sale->store_id,
                            'order_id' => $sale->midtrans_order_id,
                            'remote_gross_amount' => $remoteGrossAmount,
                            'sale_final_amount' => $sale->final_amount,
                        ]);

                        return response()->json([
                            'status' => 'amount_mismatch',
                            'message' => 'Nominal transaksi dari gateway Midtrans tidak sesuai dengan total penjualan.',
                            'sale' => $sale->load(['details.product', 'paymentMethod']),
                        ], 422);
                    }
                    $refundEvents = [];
                    DB::transaction(function () use ($sale, $transactionStatus, $transactionId, $paymentType, $midtransStatus, &$refundEvents) {
                        $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->find($sale->id);
                        if (!$lockedSale) {
                            return;
                        }
                        $actionTag = $this->handleGatewayRefundOrChargeback(
                            $lockedSale,
                            (string) $transactionStatus,
                            $transactionId ? (string) $transactionId : null,
                            $paymentType ? (string) $paymentType : null,
                            is_array($midtransStatus) ? $midtransStatus : []
                        );
                        $refundEvents[] = [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', $actionTag, $lockedSale->id];
                        $refundEvents[] = [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', $actionTag, $lockedSale->id];
                        if ($transactionStatus === 'refund') {
                            $refundEvents[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_refunded', $lockedSale->id];
                        }
                    });
                    $sale->refresh();
                    if (!empty($refundEvents)) {
                        StoreBroadcaster::dispatchMany($sale->store_id, $refundEvents);
                    }
                } else {
                    $isSuccess = false;
                    if ($transactionStatus === 'capture') {
                        $isSuccess = ($fraudStatus === 'accept');
                    } elseif ($transactionStatus === 'settlement') {
                        $isSuccess = true;
                    }

                    if ($isSuccess && !$grossAmountValid) {
                        Log::warning('Midtrans checkStatus gross_amount mismatch rejected before marking paid', [
                            'sale_id' => $sale->id,
                            'store_id' => $sale->store_id,
                            'order_id' => $sale->midtrans_order_id,
                            'remote_gross_amount' => $remoteGrossAmount,
                            'sale_final_amount' => $sale->final_amount,
                        ]);

                        return response()->json([
                            'status' => 'amount_mismatch',
                            'message' => 'Nominal pembayaran dari gateway Midtrans tidak sesuai dengan total transaksi.',
                            'sale' => $sale->load(['details.product', 'paymentMethod']),
                        ], 422);
                    } elseif ($isSuccess && $sale->payment_status !== 'paid') {
                        $didMarkPaid = false;
                        $didFlagReconciliation = false;
                        DB::transaction(function () use ($sale, $transactionId, $paymentType, $transactionStatus, &$didMarkPaid, &$didFlagReconciliation) {
                            $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->find($sale->id);
                            if (!$lockedSale || $lockedSale->payment_status === 'paid') {
                                return;
                            }

                            if (in_array($lockedSale->payment_status, ['cancelled', 'expired'], true)) {
                                Log::critical('[LATE_SETTLEMENT_AFTER_CANCEL] Midtrans checkStatus menemukan settlement/capture untuk transaksi yang sudah dibatalkan/kedaluwarsa.', [
                                    'sale_id' => $lockedSale->id,
                                    'store_id' => $lockedSale->store_id,
                                    'order_id' => $lockedSale->midtrans_order_id,
                                    'transaction_id' => $transactionId,
                                    'transaction_status' => $transactionStatus,
                                    'previous_payment_status' => $lockedSale->payment_status,
                                    'gross_amount' => $lockedSale->final_amount,
                                ]);
                                $lockedSale->payment_status = 'needs_reconciliation';
                                if ($transactionId) {
                                    $lockedSale->midtrans_transaction_id = $transactionId;
                                }
                                if ($paymentType) {
                                    $lockedSale->midtrans_payment_type = $paymentType;
                                }
                                $lockedSale->save();
                                $didFlagReconciliation = true;
                                return;
                            }

                            if (in_array($lockedSale->payment_status, ['needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
                                return;
                            }

                            $lockedSale->payment_status = 'paid';
                            $lockedSale->midtrans_transaction_id = $transactionId;
                            $lockedSale->midtrans_payment_type = $paymentType;
                            $lockedSale->save();

                            // Potong stok produk & catat mutasi keluar saat pembayaran QRIS lunas
                            $this->deductStock($lockedSale);

                            $this->createAccountingJournals($lockedSale);
                            $didMarkPaid = true;
                        });

                        $sale->refresh();

                        if ($didMarkPaid) {
                            StoreBroadcaster::dispatchMany($sale->store_id, [
                                [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'paid', $sale->id],
                                [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_deducted', $sale->id],
                                [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'paid', $sale->id],
                            ]);
                        } elseif ($didFlagReconciliation) {
                            StoreBroadcaster::dispatchMany($sale->store_id, [
                                [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'needs_reconciliation', $sale->id],
                            ]);
                        }
                    } elseif (in_array($transactionStatus, ['cancel', 'deny', 'expire'], true) && !in_array($sale->payment_status, ['paid', 'expired', 'cancelled', 'needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
                        $didMarkExpired = false;
                        $restoredStock = false;
                        DB::transaction(function () use ($sale, &$didMarkExpired, &$restoredStock) {
                            $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->find($sale->id);
                            if (!$lockedSale || in_array($lockedSale->payment_status, ['paid', 'expired', 'cancelled', 'needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
                                return;
                            }

                            $lockedSale->payment_status = 'expired';
                            $lockedSale->save();
                            $didMarkExpired = true;

                            // Kembalikan stok produk HANYA jika sebelumnya sempat terpotong dan belum pernah direstorasi
                            $restoredStock = $this->restoreStockIfDeducted($lockedSale);
                        });
                        $sale->refresh();

                        if ($didMarkExpired) {
                            $events = [[StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'expired', $sale->id]];
                            if ($restoredStock) {
                                $events[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_restored', $sale->id];
                            }
                            StoreBroadcaster::dispatchMany($sale->store_id, $events);
                        }
                    }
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
            if (!$lockedSale) {
                abort(404, 'Transaksi tidak ditemukan.');
            }

            // Jika transaksi sudah kedaluwarsa, dibatalkan, atau berstatus rekonsiliasi/refund, tolak perubahan status menjadi paid
            if (in_array($lockedSale->payment_status, ['expired', 'cancelled', 'needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
                return response()->json([
                    'status' => $lockedSale->payment_status,
                    'message' => 'Transaksi sudah kedaluwarsa, dibatalkan, atau tidak dapat dilunasi ulang.',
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
     * Tangani refund penuh, partial_refund, dan chargeback dari gateway Midtrans secara idempoten.
     * Wajib dipanggil di dalam DB::transaction setelah Sale::lockForUpdate().
     * Keputusan konservatif: MDR/platform fee TIDAK dikembalikan saat refund/chargeback.
     */
    protected function handleGatewayRefundOrChargeback(
        Sale $lockedSale,
        string $transactionStatus,
        ?string $transactionId,
        ?string $paymentType,
        array $payload
    ): string {
        $previousStatus = (string) $lockedSale->payment_status;
        $saleFinal = (float) $lockedSale->final_amount;
        $alreadyRefunded = (float) ($lockedSale->gateway_refunded_amount ?? 0);

        if ($transactionId) {
            $lockedSale->midtrans_transaction_id = $transactionId;
        }
        if ($paymentType) {
            $lockedSale->midtrans_payment_type = $paymentType;
        }

        // Jangan ubah status terminal refunded/chargeback oleh notifikasi susulan
        if (in_array($previousStatus, ['refunded', 'chargeback'], true)) {
            $lockedSale->save();
            return $previousStatus;
        }

        $hasOriginalJournal = $lockedSale->journalEntries()->withoutGlobalScopes()->exists();
        $wasBookedPaid = in_array($previousStatus, ['paid', 'partial_refund'], true);

        $extractRefundAmount = static function (array $data): ?float {
            if (isset($data['refund_amount']) && is_numeric($data['refund_amount'])) {
                return (float) $data['refund_amount'];
            }
            if (!empty($data['refunds']) && is_array($data['refunds'])) {
                return (float) array_sum(array_map(
                    static fn ($r) => (is_array($r) && isset($r['refund_amount']) && is_numeric($r['refund_amount']))
                        ? (float) $r['refund_amount']
                        : 0.0,
                    $data['refunds']
                ));
            }
            return null;
        };

        if ($transactionStatus === 'partial_refund') {
            $rawRefund = $extractRefundAmount($payload) ?? 0.0;
            $cumulativeAmount = min($saleFinal, max($alreadyRefunded, round($rawRefund, 2)));
        } elseif ($transactionStatus === 'refund') {
            $cumulativeAmount = $saleFinal;
        } elseif ($transactionStatus === 'partial_chargeback') {
            $extractedCb = $extractRefundAmount($payload);
            $rawChargeback = $extractedCb !== null ? $extractedCb : $saleFinal;
            $cumulativeAmount = min($saleFinal, max($alreadyRefunded, round($rawChargeback, 2)));
        } else {
            $cumulativeAmount = $saleFinal;
        }

        // Penjaga status (R2):
        // Jurnal pembalik uang/HPP hanya boleh dibuat bila Sale punya jurnal penjualan asli
        // DAN status sebelumnya paid atau partial_refund. Jika sebelumnya needs_reconciliation/pending/cancelled/expired,
        // jangan buat jurnal pembalik dan jangan ubah status menjadi paid (biarkan alur resolve T4 menutup needs_reconciliation).
        if (!$wasBookedPaid || !$hasOriginalJournal) {
            $lockedSale->gateway_refunded_amount = $cumulativeAmount;
            $lockedSale->save();

            Log::critical('[MIDTRANS_REFUND_ON_UNBOOKED_SALE] Webhook refund/chargeback diterima untuk transaksi tanpa status paid berjurnal. Jurnal pembalik dilewati dan status tidak diubah menjadi paid.', [
                'sale_id' => $lockedSale->id,
                'store_id' => $lockedSale->store_id,
                'order_id' => $lockedSale->midtrans_order_id,
                'transaction_id' => $transactionId,
                'transaction_status' => $transactionStatus,
                'previous_payment_status' => $previousStatus,
                'has_original_journal' => $hasOriginalJournal,
                'gateway_refunded_amount' => $cumulativeAmount,
            ]);

            if (function_exists('activity')) {
                activity('Sale')
                    ->performedOn($lockedSale)
                    ->withProperties([
                        'transaction_status' => $transactionStatus,
                        'previous_payment_status' => $previousStatus,
                        'has_original_journal' => $hasOriginalJournal,
                        'gateway_refunded_amount' => $cumulativeAmount,
                    ])
                    ->log("Webhook Midtrans ({$transactionStatus}) diterima saat status '{$previousStatus}' tanpa jurnal penjualan asli; gateway_refunded_amount={$cumulativeAmount} dicatat tanpa jurnal pembalik.");
            }

            return $previousStatus;
        }

        // Penjaga double-refund dengan Retur POS manual:
        // Jika total retur manual POS + refund gateway melebihi final_amount transaksi, JANGAN buat jurnal pembalik ganda / restock ganda.
        // Tandai needs_reconciliation & Log::critical untuk penyelesaian manual.
        $existingManualRefunds = (float) $lockedSale->returns()->withoutGlobalScopes()->sum('total_refund_amount');
        if ($existingManualRefunds > 0.009 && ($existingManualRefunds + $cumulativeAmount) > ($saleFinal + 0.01)) {
            $lockedSale->gateway_refunded_amount = $cumulativeAmount;
            $lockedSale->payment_status = 'needs_reconciliation';
            $lockedSale->save();

            Log::critical('[MIDTRANS_OVER_REFUND_WITH_MANUAL_RETURN] Total retur POS manual + refund Midtrans melebihi final_amount transaksi. Ditahan sebagai needs_reconciliation untuk mencegah jurnal/restock ganda.', [
                'sale_id' => $lockedSale->id,
                'store_id' => $lockedSale->store_id,
                'order_id' => $lockedSale->midtrans_order_id,
                'transaction_id' => $transactionId,
                'transaction_status' => $transactionStatus,
                'sale_final_amount' => $saleFinal,
                'existing_manual_refunds' => $existingManualRefunds,
                'gateway_refunded_amount' => $cumulativeAmount,
            ]);

            if (function_exists('activity')) {
                activity('Sale')
                    ->performedOn($lockedSale)
                    ->withProperties([
                        'transaction_status' => $transactionStatus,
                        'sale_final_amount' => $saleFinal,
                        'existing_manual_refunds' => $existingManualRefunds,
                        'gateway_refunded_amount' => $cumulativeAmount,
                    ])
                    ->log("Konflik refund Midtrans ({$transactionStatus}, Rp {$cumulativeAmount}) dengan retur POS manual (Rp {$existingManualRefunds}) pada Sale #{$lockedSale->id}; ditandai needs_reconciliation.");
            }

            return 'needs_reconciliation';
        }

        if ($transactionStatus === 'partial_refund') {
            $deltaRefund = round($cumulativeAmount - $alreadyRefunded, 2);

            // Sale TETAP paid hanya karena status sebelumnya paid/partial_refund berjurnal
            $lockedSale->payment_status = 'paid';
            $lockedSale->gateway_refunded_amount = $cumulativeAmount;
            $lockedSale->save();

            if ($deltaRefund > 0.009) {
                $this->postGatewayRefundMoneyJournals($lockedSale, $deltaRefund, 'Refund Parsial Midtrans');
            }

            Log::warning("Midtrans partial_refund diproses untuk Sale #{$lockedSale->id}", [
                'sale_id' => $lockedSale->id,
                'store_id' => $lockedSale->store_id,
                'delta_refund' => $deltaRefund,
                'cumulative_refund' => $cumulativeAmount,
            ]);

            return 'partial_refund';
        }

        if ($transactionStatus === 'refund') {
            $deltaRefund = round(max(0.0, $saleFinal - $alreadyRefunded), 2);
            $lockedSale->payment_status = 'refunded';
            $lockedSale->gateway_refunded_amount = $saleFinal;
            $lockedSale->save();

            if ($deltaRefund > 0.009) {
                $this->postGatewayRefundMoneyJournals($lockedSale, $deltaRefund, 'Refund Penuh Midtrans', true);
            }

            // Kembalikan stok sekali saja + balik jurnal HPP/Persediaan secara idempoten (termasuk kasus oversold saat OUT qty = 0)
            $restored = $this->restoreStockIfDeducted($lockedSale);
            $this->postGatewayRefundCogsJournals($lockedSale);

            Log::warning("Midtrans refund penuh diproses untuk Sale #{$lockedSale->id}", [
                'sale_id' => $lockedSale->id,
                'store_id' => $lockedSale->store_id,
                'delta_refund' => $deltaRefund,
                'stock_restored' => $restored,
            ]);

            return 'refunded';
        }

        // chargeback / partial_chargeback -> balik uang TANPA mengembalikan stok + Log::critical
        $deltaChargeback = round($cumulativeAmount - $alreadyRefunded, 2);
        $isPartialChargeback = ($transactionStatus === 'partial_chargeback') && ($cumulativeAmount < ($saleFinal - 0.01));

        $lockedSale->payment_status = $isPartialChargeback ? 'paid' : 'chargeback';
        $lockedSale->gateway_refunded_amount = $cumulativeAmount;
        $lockedSale->save();

        if ($deltaChargeback > 0.009) {
            $label = $isPartialChargeback ? 'Chargeback Parsial Midtrans' : 'Chargeback Midtrans';
            $this->postGatewayRefundMoneyJournals($lockedSale, $deltaChargeback, $label, !$isPartialChargeback);
        }

        Log::critical("[MIDTRANS_CHARGEBACK] Chargeback terdeteksi untuk Sale #{$lockedSale->id} (stok TIDAK dikembalikan).", [
            'sale_id' => $lockedSale->id,
            'store_id' => $lockedSale->store_id,
            'order_id' => $lockedSale->midtrans_order_id,
            'transaction_id' => $transactionId,
            'transaction_status' => $transactionStatus,
            'delta_chargeback' => $deltaChargeback,
            'cumulative_chargeback' => $cumulativeAmount,
        ]);

        return $isPartialChargeback ? 'partial_chargeback' : 'chargeback';
    }

    /**
     * Jurnal pembalik uang refund/chargeback proporsional:
     * Debit Pendapatan (4101) + Debit PPN (2102), Kredit Bank (1102) + Kredit Diskon (5103).
     * Dijamin seimbang Debit === Kredit hingga sen terakhir, serta menambah sales.gateway_refund_journaled_amount.
     */
    protected function postGatewayRefundMoneyJournals(
        Sale $sale,
        float $refundAmount,
        string $label,
        bool $absorbResiduals = false
    ): void {
        $refundAmount = round($refundAmount, 2);
        if ($refundAmount <= 0) {
            return;
        }

        $storeId = $sale->store_id;
        $bankAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1102')->first()
            ?? Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1101')->firstOrFail();
        $revenueAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '4101')->firstOrFail();
        $discountAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5103')->first();
        $taxAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '2102')->first();

        $saleFinal = (float) $sale->final_amount;
        $saleTax = (float) ($sale->tax_amount ?? 0);
        $saleDiscount = (float) ($sale->discount_amount ?? 0);

        $priorReturnIds = $sale->returns()->withoutGlobalScopes()->pluck('id')->all();

        $discountPortion = 0.0;
        if ($saleDiscount > 0 && $saleFinal > 0 && $discountAccount) {
            $alreadyReversedDiscount = (float) JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('account_id', $discountAccount->id)
                ->where(function ($q) use ($sale, $priorReturnIds) {
                    $q->where(function ($sq) use ($sale) {
                        $sq->where('journalable_type', Sale::class)
                            ->where('journalable_id', $sale->id);
                    });
                    if (!empty($priorReturnIds)) {
                        $q->orWhere(function ($sq) use ($priorReturnIds) {
                            $sq->where('journalable_type', \App\Models\SaleReturn::class)
                                ->whereIn('journalable_id', $priorReturnIds);
                        });
                    }
                })
                ->sum('credit');
            $remainingDiscount = max(0.0, round($saleDiscount - $alreadyReversedDiscount, 2));
            if ($remainingDiscount > 0) {
                $discountPortion = $absorbResiduals
                    ? $remainingDiscount
                    : min($remainingDiscount, round($refundAmount * ($saleDiscount / $saleFinal), 2));
            }
        }

        $grossReversal = round($refundAmount + $discountPortion, 2);

        $taxPortion = 0.0;
        if ($saleTax > 0 && $saleFinal > 0 && $taxAccount) {
            $alreadyReversedTax = (float) JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('account_id', $taxAccount->id)
                ->where(function ($q) use ($sale, $priorReturnIds) {
                    $q->where(function ($sq) use ($sale) {
                        $sq->where('journalable_type', Sale::class)
                            ->where('journalable_id', $sale->id);
                    });
                    if (!empty($priorReturnIds)) {
                        $q->orWhere(function ($sq) use ($priorReturnIds) {
                            $sq->where('journalable_type', \App\Models\SaleReturn::class)
                                ->whereIn('journalable_id', $priorReturnIds);
                        });
                    }
                })
                ->sum('debit');
            $remainingTax = max(0.0, round($saleTax - $alreadyReversedTax, 2));
            if ($remainingTax > 0) {
                $taxPortion = $absorbResiduals
                    ? min($remainingTax, $grossReversal)
                    : min($remainingTax, round($refundAmount * ($saleTax / $saleFinal), 2), $grossReversal);
            }
        }

        $revenuePortion = round($grossReversal - $taxPortion, 2);

        if ($revenuePortion > 0) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $revenueAccount->id,
                'date' => now(),
                'debit' => $revenuePortion,
                'credit' => 0,
                'description' => "{$label} Sale #{$sale->id}",
                'journalable_id' => $sale->id,
                'journalable_type' => Sale::class,
            ]);
        }

        if ($taxPortion > 0 && $taxAccount) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $taxAccount->id,
                'date' => now(),
                'debit' => $taxPortion,
                'credit' => 0,
                'description' => "Pembalikan PPN {$label} Sale #{$sale->id}",
                'journalable_id' => $sale->id,
                'journalable_type' => Sale::class,
            ]);
        }

        if ($discountPortion > 0 && $discountAccount) {
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $discountAccount->id,
                'date' => now(),
                'debit' => 0,
                'credit' => $discountPortion,
                'description' => "Pembalikan Diskon {$label} Sale #{$sale->id}",
                'journalable_id' => $sale->id,
                'journalable_type' => Sale::class,
            ]);
        }

        JournalEntry::create([
            'store_id' => $storeId,
            'account_id' => $bankAccount->id,
            'date' => now(),
            'debit' => 0,
            'credit' => $refundAmount,
            'description' => "{$label} Sale #{$sale->id}",
            'journalable_id' => $sale->id,
            'journalable_type' => Sale::class,
        ]);

        // Catat nominal refund gateway yang benar-benar telah dibukukan ke jurnal
        $sale->gateway_refund_journaled_amount = round(
            (float) ($sale->gateway_refund_journaled_amount ?? 0) + $refundAmount,
            2
        );
        $sale->save();
    }

    /**
     * Ambil total kuantitas yang sudah diretur manual lewat SaleReturn per product_id untuk suatu Sale.
     *
     * @return array<int, int>
     */
    protected function getAlreadyReturnedQtyByProduct(Sale $sale): array
    {
        return DB::table('sale_return_details')
            ->join('sale_returns', 'sale_return_details.sale_return_id', '=', 'sale_returns.id')
            ->where('sale_returns.sale_id', $sale->id)
            ->selectRaw('sale_return_details.product_id, COALESCE(SUM(sale_return_details.quantity), 0) as total_returned')
            ->groupBy('sale_return_details.product_id')
            ->pluck('total_returned', 'sale_return_details.product_id')
            ->map(fn ($v) => (int) $v)
            ->all();
    }

    /**
     * Balik HPP & Persediaan sekali saja saat refund penuh (barang kembali ke stok),
     * dikurangi unit yang sudah lebih dulu diretur secara manual lewat POS agar tidak double-reverse.
     */
    protected function postGatewayRefundCogsJournals(Sale $sale): void
    {
        $storeId = $sale->store_id;
        $cogsAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5101')->first();
        $stockAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1103')->first();

        if (!$cogsAccount || !$stockAccount) {
            return;
        }

        // Idempoten: pastikan jurnal HPP asli (debit 5101) ada untuk Sale ini dan belum pernah dibalik melalui refund gateway
        $originalCogsDebit = (float) JournalEntry::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->where('account_id', $cogsAccount->id)
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->sum('debit');

        if ($originalCogsDebit <= 0.009) {
            return;
        }

        $alreadyReversedGatewayCogs = (float) JournalEntry::withoutGlobalScopes()
            ->where('store_id', $storeId)
            ->where('account_id', $cogsAccount->id)
            ->where('journalable_type', Sale::class)
            ->where('journalable_id', $sale->id)
            ->sum('credit');

        if ($alreadyReversedGatewayCogs > 0.009) {
            return;
        }

        $returnedRemaining = $this->getAlreadyReturnedQtyByProduct($sale);
        $totalCost = 0.0;
        $details = $sale->details()->with(['product' => fn ($q) => $q->withoutGlobalScopes()])->get();
        foreach ($details as $detail) {
            $detailQty = (int) $detail->quantity;
            $alreadyRet = (int) ($returnedRemaining[$detail->product_id] ?? 0);
            $skipQty = min($detailQty, $alreadyRet);
            $returnedRemaining[$detail->product_id] = max(0, $alreadyRet - $skipQty);
            $netQty = max(0, $detailQty - $skipQty);

            if ($netQty <= 0) {
                continue;
            }

            // Hormati cost_per_unit === 0 yang sah (cek !== null, bukan > 0)
            $unitCost = ($detail->cost_per_unit !== null)
                ? (float) $detail->cost_per_unit
                : (float) ($detail->product?->cost ?? 0);
            $totalCost += $unitCost * $netQty;
        }
        $totalCost = round($totalCost, 2);

        $priorReturnIds = $sale->returns()->withoutGlobalScopes()->pluck('id')->all();
        $alreadyReversedManualCogs = empty($priorReturnIds)
            ? 0.0
            : (float) JournalEntry::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('account_id', $cogsAccount->id)
                ->where('journalable_type', \App\Models\SaleReturn::class)
                ->whereIn('journalable_id', $priorReturnIds)
                ->sum('credit');

        $maxReversibleCogs = round(max(0.0, $originalCogsDebit - $alreadyReversedManualCogs - $alreadyReversedGatewayCogs), 2);
        $totalCost = round(min($totalCost, $maxReversibleCogs), 2);

        if ($totalCost <= 0.009) {
            return;
        }

        JournalEntry::create([
            'store_id' => $storeId,
            'account_id' => $stockAccount->id,
            'date' => now(),
            'debit' => $totalCost,
            'credit' => 0,
            'description' => "Pembalikan Persediaan Refund Midtrans Sale #{$sale->id}",
            'journalable_id' => $sale->id,
            'journalable_type' => Sale::class,
        ]);

        JournalEntry::create([
            'store_id' => $storeId,
            'account_id' => $cogsAccount->id,
            'date' => now(),
            'debit' => 0,
            'credit' => $totalCost,
            'description' => "Pembalikan HPP Refund Midtrans Sale #{$sale->id}",
            'journalable_id' => $sale->id,
            'journalable_type' => Sale::class,
        ]);
    }

    /**
     * Helper to create double-entry journal entries for Midtrans non-cash sales
     */
    protected function createAccountingJournals(Sale $sale): void
    {
        // Hindari duplikasi jurnal
        if ($sale->journalEntries()->withoutGlobalScopes()->exists()) {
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

        $details = $sale->details()->with(['product' => fn($q) => $q->withoutGlobalScopes()])->get();
        foreach ($details as $detail) {
            $product = $detail->product;
            $unitCost = ($detail->cost_per_unit !== null)
                ? (float) $detail->cost_per_unit
                : (float) ($product?->cost ?? 0);
            $totalCost += $unitCost * $detail->quantity;
        }
        $totalCost = round($totalCost, 2);

        // Hitung & simpan snapshot biaya MDR / Platform Fee SEKALI via PlatformFeeCalculator (sumber tunggal)
        $feeSnapshot = app(PlatformFeeCalculator::class)->snapshotForSale($sale);
        $mdrFee = (float) $feeSnapshot['total_fee_amount'];

        $mdrExpenseAccount = $mdrFee > 0
            ? Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5102')->first()
            : null;

        if ($mdrFee > 0 && $mdrExpenseAccount) {
            $netToBank = round((float) $sale->final_amount - $mdrFee, 2);

            // 1a. Debit Bank/Midtrans (1102) sebesar nominal bersih setelah MDR & fee platform
            if ($netToBank > 0) {
                JournalEntry::create([
                    'store_id' => $storeId,
                    'account_id' => $bankAccount->id,
                    'date' => now(),
                    'debit' => $netToBank,
                    'credit' => 0,
                    'description' => "Penjualan QRIS/Midtrans #{$sale->id}",
                    'journalable_id' => $sale->id,
                    'journalable_type' => Sale::class
                ]);
            }

            // 1b. Debit Biaya Operasional / MDR Platform (5102)
            JournalEntry::create([
                'store_id' => $storeId,
                'account_id' => $mdrExpenseAccount->id,
                'date' => now(),
                'debit' => $mdrFee,
                'credit' => 0,
                'description' => "Biaya MDR / Platform QRIS/Midtrans #{$sale->id}",
                'journalable_id' => $sale->id,
                'journalable_type' => Sale::class
            ]);
        } else {
            // 1. Debit Bank/Midtrans (1102) penuh (skip bila final_amount 0)
            if ((float) $sale->final_amount > 0) {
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
            }
        }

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
        if ($grossRevenue > 0) {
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
        }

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
        $alreadyMoved = StockMovement::where('sourceable_id', $sale->id)
            ->where('sourceable_type', Sale::class)
            ->where('movement_type', 'OUT')
            ->exists();

        if ($alreadyMoved) {
            return;
        }

        $details = $sale->details()->orderBy('product_id')->get();
        if ($details->isEmpty()) {
            return;
        }

        // Kunci seluruh produk terkait secara deterministik & validasi kecukupan stok terlebih dahulu
        $lockedProducts = [];
        foreach ($details as $detail) {
            $product = $lockedProducts[$detail->product_id] ?? Product::withoutGlobalScopes()
                ->where('store_id', $sale->store_id)
                ->lockForUpdate()
                ->find($detail->product_id);

            if (!$product) {
                Log::error("Midtrans deductStock OVERSOLD/MISSING PRODUCT: Product #{$detail->product_id} not found for paid Sale #{$sale->id}. Pelunasan tetap dibukukan.");
                continue;
            }

            $lockedProducts[$detail->product_id] = $product;
        }

        // Hitung total kebutuhan kuantitas per produk (untuk mendeteksi oversold tanpa membatalkan pelunasan)
        $requiredByProduct = [];
        foreach ($details as $detail) {
            if (!isset($lockedProducts[$detail->product_id])) {
                continue;
            }
            $requiredByProduct[$detail->product_id] = ($requiredByProduct[$detail->product_id] ?? 0) + (int) $detail->quantity;
        }

        foreach ($requiredByProduct as $productId => $requiredQty) {
            $product = $lockedProducts[$productId];
            if ((int) $product->stock < $requiredQty) {
                Log::error("Midtrans deductStock OVERSOLD ALERT: Stok tidak mencukupi saat settlement untuk Product #{$product->id} ({$product->name}) pada Sale #{$sale->id}. Tersedia: {$product->stock}, Dibutuhkan: {$requiredQty}. Transaksi tetap dibukukan sebagai paid dan stok di-clamp ke 0.");
            }
        }

        foreach ($details as $detail) {
            $product = $lockedProducts[$detail->product_id] ?? null;
            if (!$product) {
                continue;
            }

            $currentStock = max(0, (int) $product->stock);
            $qty = (int) $detail->quantity;
            $deducted = min($currentStock, $qty);
            $oversoldQty = $qty - $deducted;
            $product->stock = $currentStock - $deducted;
            $product->save();

            $oversoldNote = $oversoldQty > 0
                ? " [OVERSOLD - oversold_qty={$oversoldQty}, stok di-clamp ke 0, cek fisik stok]"
                : '';

            // Catat quantity sesuai jumlah fisik yang benar-benar terpotong agar kartu stok tetap sinkron dengan products.stock
            StockMovement::create([
                'store_id' => $sale->store_id,
                'stockable_id' => $detail->product_id,
                'stockable_type' => Product::class,
                'movement_type' => 'OUT',
                'quantity' => $deducted,
                'sourceable_id' => $sale->id,
                'sourceable_type' => Sale::class,
                'notes' => "Pemotongan stok pembayaran Midtrans/QRIS Sale #{$sale->id}{$oversoldNote}",
            ]);
        }
    }

    /**
     * Kembalikan stok produk untuk transaksi yang dibatalkan/kedaluwarsa secara idempoten.
     * Wajib dipanggil di dalam DB::transaction setelah Sale::lockForUpdate().
     */
    protected function restoreStockIfDeducted(Sale $lockedSale): bool
    {
        $outByProduct = StockMovement::where('sourceable_id', $lockedSale->id)
            ->where('sourceable_type', Sale::class)
            ->where('movement_type', 'OUT')
            ->selectRaw('stockable_id, COALESCE(SUM(quantity), 0) as total_out')
            ->groupBy('stockable_id')
            ->pluck('total_out', 'stockable_id');

        if ($outByProduct->isEmpty()) {
            return false;
        }

        $alreadyRestored = StockMovement::where('sourceable_id', $lockedSale->id)
            ->where('sourceable_type', Sale::class)
            ->where('movement_type', 'IN')
            ->exists();

        if ($alreadyRestored) {
            return false;
        }

        $alreadyReturnedByProduct = $this->getAlreadyReturnedQtyByProduct($lockedSale);
        $restored = false;
        foreach ($outByProduct as $productId => $qtyRaw) {
            $alreadyRetQty = (int) ($alreadyReturnedByProduct[$productId] ?? 0);
            $qty = max(0, (int) $qtyRaw - $alreadyRetQty);
            if ($qty <= 0) {
                continue;
            }

            $itemAlreadyRestored = StockMovement::where('store_id', $lockedSale->store_id)
                ->where('stockable_id', $productId)
                ->where('stockable_type', Product::class)
                ->where('sourceable_id', $lockedSale->id)
                ->where('sourceable_type', Sale::class)
                ->where('movement_type', 'IN')
                ->exists();

            if ($itemAlreadyRestored) {
                continue;
            }

            $product = Product::withoutGlobalScopes()
                ->where('store_id', $lockedSale->store_id)
                ->lockForUpdate()
                ->find($productId);

            if ($product) {
                $product->increment('stock', $qty);
                StockMovement::create([
                    'store_id' => $lockedSale->store_id,
                    'stockable_id' => $productId,
                    'stockable_type' => Product::class,
                    'movement_type' => 'IN',
                    'quantity' => $qty,
                    'sourceable_id' => $lockedSale->id,
                    'sourceable_type' => Sale::class,
                    'notes' => "Restorasi stok pembatalan/kedaluwarsa pembayaran Midtrans Sale #{$lockedSale->id}",
                ]);
                $restored = true;
            }
        }

        return $restored;
    }

    /**
     * Batalkan transaksi QRIS yang masih berstatus pending oleh kasir.
     * Sebelum membatalkan secara lokal, hubungi Midtrans Cancel API untuk mencegah
     * pembatalan lokal pada transaksi yang sebenarnya sudah dibayar pelanggan.
     */
    public function cancelPendingPayment(Sale $sale, MidtransService $midtransService)
    {
        if (!in_array($sale->payment_status, ['pending', 'cancelled', 'expired'], true)) {
            return response()->json([
                'status' => $sale->payment_status,
                'message' => 'Transaksi yang sudah lunas, direfund, atau menunggu rekonsiliasi tidak dapat dibatalkan.',
            ], 422);
        }

        $isDemo = (!empty($sale->midtrans_snap_token) && str_starts_with((string) $sale->midtrans_snap_token, 'DEMO-'))
            || (!empty($sale->midtrans_order_id) && str_starts_with((string) $sale->midtrans_order_id, 'DEMO-'));

        // Untuk transaksi real yang masih pending, batalkan terlebih dahulu di sisi Midtrans
        if (!$isDemo && !empty($sale->midtrans_order_id) && $sale->payment_status === 'pending') {
            $midtransService->forSale($sale);
            $cancelResult = $midtransService->cancelTransaction($sale->midtrans_order_id);

            if (!empty($cancelResult['already_paid'])) {
                $rawPayload = is_array($cancelResult['raw'] ?? null) ? $cancelResult['raw'] : [];
                $remoteGrossAmount = $rawPayload['gross_amount'] ?? null;
                $grossAmountMatches = $this->isGrossAmountMatching($remoteGrossAmount, $sale->final_amount);

                $didSyncPaid = false;
                $didFlagReconciliation = false;
                DB::transaction(function () use ($sale, $cancelResult, $grossAmountMatches, $remoteGrossAmount, &$didSyncPaid, &$didFlagReconciliation) {
                    $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->find($sale->id);
                    if (!$lockedSale) {
                        return;
                    }

                    if (in_array($lockedSale->payment_status, ['paid', 'completed', 'needs_reconciliation', 'refunded', 'partial_refund', 'chargeback'], true)) {
                        return;
                    }

                    if (!$grossAmountMatches) {
                        Log::critical('[MIDTRANS_CANCEL_ALREADY_PAID_AMOUNT_MISMATCH] Midtrans melaporkan transaksi sudah dibayar saat pembatalan, tetapi gross_amount tidak sesuai dengan final_amount. Ditandai needs_reconciliation.', [
                            'sale_id' => $lockedSale->id,
                            'store_id' => $lockedSale->store_id,
                            'order_id' => $lockedSale->midtrans_order_id,
                            'remote_gross_amount' => $remoteGrossAmount,
                            'sale_final_amount' => $lockedSale->final_amount,
                            'transaction_id' => $cancelResult['transaction_id'] ?? null,
                            'payment_type' => $cancelResult['payment_type'] ?? null,
                        ]);

                        $lockedSale->payment_status = 'needs_reconciliation';
                        if (!empty($cancelResult['transaction_id'])) {
                            $lockedSale->midtrans_transaction_id = $cancelResult['transaction_id'];
                        }
                        if (!empty($cancelResult['payment_type'])) {
                            $lockedSale->midtrans_payment_type = $cancelResult['payment_type'];
                        }
                        $lockedSale->save();
                        $didFlagReconciliation = true;
                        return;
                    }

                    if (in_array($lockedSale->payment_status, ['cancelled', 'expired'], true)) {
                        Log::critical('[LATE_SETTLEMENT_AFTER_CANCEL] Midtrans cancelPendingPayment menemukan transaksi sudah dibayar setelah status lokal berubah menjadi cancelled/expired. Ditandai needs_reconciliation.', [
                            'sale_id' => $lockedSale->id,
                            'store_id' => $lockedSale->store_id,
                            'order_id' => $lockedSale->midtrans_order_id,
                            'previous_payment_status' => $lockedSale->payment_status,
                            'remote_gross_amount' => $remoteGrossAmount,
                            'transaction_id' => $cancelResult['transaction_id'] ?? null,
                            'payment_type' => $cancelResult['payment_type'] ?? null,
                        ]);

                        $lockedSale->payment_status = 'needs_reconciliation';
                        if (!empty($cancelResult['transaction_id'])) {
                            $lockedSale->midtrans_transaction_id = $cancelResult['transaction_id'];
                        }
                        if (!empty($cancelResult['payment_type'])) {
                            $lockedSale->midtrans_payment_type = $cancelResult['payment_type'];
                        }
                        $lockedSale->save();
                        $didFlagReconciliation = true;
                        return;
                    }

                    $lockedSale->payment_status = 'paid';
                    if (!empty($cancelResult['transaction_id'])) {
                        $lockedSale->midtrans_transaction_id = $cancelResult['transaction_id'];
                    }
                    if (!empty($cancelResult['payment_type'])) {
                        $lockedSale->midtrans_payment_type = $cancelResult['payment_type'];
                    }
                    $lockedSale->save();

                    $this->deductStock($lockedSale);
                    $this->createAccountingJournals($lockedSale);
                    $didSyncPaid = true;
                });

                $sale->refresh();

                if ($didSyncPaid) {
                    StoreBroadcaster::dispatchMany($sale->store_id, [
                        [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'paid', $sale->id],
                        [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_deducted', $sale->id],
                        [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'paid', $sale->id],
                    ]);
                } elseif ($didFlagReconciliation) {
                    StoreBroadcaster::dispatchMany($sale->store_id, [
                        [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'needs_reconciliation', $sale->id],
                    ]);
                }

                $alreadyPaidMsg = $sale->payment_status === 'needs_reconciliation'
                    ? 'Pembayaran sudah tercatat di Midtrans namun terdapat ketidaksesuaian nominal atau status lokal sehingga transaksi ditandai perlu rekonsiliasi.'
                    : 'Pembayaran sudah berhasil (lunas) di Midtrans sehingga tidak dapat dibatalkan. Status transaksi telah disinkronkan menjadi paid.';

                return response()->json([
                    'status' => $sale->payment_status,
                    'already_paid' => true,
                    'message' => $alreadyPaidMsg,
                    'sale' => $sale->load(['details.product', 'paymentMethod']),
                ], 422);
            }

            if (empty($cancelResult['cancelled'])) {
                Log::warning('Midtrans cancelPendingPayment gagal membatalkan transaksi di Midtrans; status lokal tidak diubah.', [
                    'sale_id' => $sale->id,
                    'store_id' => $sale->store_id,
                    'order_id' => $sale->midtrans_order_id,
                    'cancel_result' => $cancelResult,
                ]);

                return response()->json([
                    'status' => $sale->payment_status,
                    'message' => 'Gagal membatalkan transaksi di Midtrans; silakan coba lagi agar status tetap sinkron.',
                ], 503);
            }
        }

        $didCancel = false;
        $restoredStock = false;
        DB::transaction(function () use ($sale, &$didCancel, &$restoredStock) {
            $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->find($sale->id);
            if (!$lockedSale) {
                return;
            }

            if (!in_array($lockedSale->payment_status, ['pending', 'cancelled', 'expired'], true)) {
                abort(422, 'Transaksi yang sudah lunas, direfund, atau menunggu rekonsiliasi tidak dapat dibatalkan.');
            }

            if ($lockedSale->payment_status === 'pending') {
                $lockedSale->payment_status = 'cancelled';
                $lockedSale->save();
                $didCancel = true;

                // Kembalikan stok HANYA jika sebelumnya sempat terpotong dan belum pernah direstorasi
                $restoredStock = $this->restoreStockIfDeducted($lockedSale);
            }
        });

        if ($didCancel) {
            $cancelEvents = [[StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'cancelled', $sale->id]];
            if ($restoredStock) {
                $cancelEvents[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_restored', $sale->id];
            }
            StoreBroadcaster::dispatchMany($sale->store_id, $cancelEvents);
        }

        return response()->json([
            'status' => 'cancelled',
            'message' => 'Transaksi QRIS berhasil dibatalkan.'
        ]);
    }

    /**
     * Selesaikan transaksi penjualan berstatus needs_reconciliation (mis. late settlement setelah cancel/expire).
     */
    public function resolveSaleReconciliation(Request $request, $saleId)
    {
        $validated = $request->validate([
            'action' => 'required|in:accept_payment,mark_refunded',
            'note' => 'required|string|min:3|max:500',
        ], [
            'action.required' => 'Tindakan rekonsiliasi wajib dipilih.',
            'action.in' => 'Tindakan rekonsiliasi harus accept_payment atau mark_refunded.',
            'note.required' => 'Catatan rekonsiliasi wajib diisi.',
        ]);

        $actor = $request->user();
        $sale = Sale::withoutGlobalScopes()->findOrFail($saleId);

        if (!$actor->hasRole('Developer') && (int) $sale->store_id !== (int) $actor->store_id) {
            return response()->json(['message' => 'Transaksi tidak ditemukan.'], 404);
        }

        $cleanNote = trim($validated['note']);
        $action = $validated['action'];

        $result = DB::transaction(function () use ($sale, $action, $cleanNote, $actor) {
            $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->findOrFail($sale->id);

            if ($lockedSale->payment_status !== 'needs_reconciliation') {
                return ['status' => 'not_needs_reconciliation'];
            }

            $hasOriginalJournal = $lockedSale->journalEntries()->withoutGlobalScopes()->exists();
            $saleFinal = round((float) $lockedSale->final_amount, 2);
            $gatewayRefunded = round((float) ($lockedSale->gateway_refunded_amount ?? 0), 2);
            $alreadyJournaled = round((float) ($lockedSale->gateway_refund_journaled_amount ?? 0), 2);
            $existingManualRefunds = round((float) $lockedSale->returns()->withoutGlobalScopes()->sum('total_refund_amount'), 2);
            $unbookedGatewayRefund = round(max(0.0, $gatewayRefunded - $alreadyJournaled), 2);

            if ($action === 'accept_payment') {
                // Refund penuh di Midtrans tidak pernah boleh diterima sebagai lunas (baik UNBOOKED maupun BOOKED)
                if ($saleFinal > 0 && $gatewayRefunded >= ($saleFinal - 0.01)) {
                    abort(
                        422,
                        'Transaksi ini sudah menerima refund penuh di Midtrans sehingga tidak dapat diterima sebagai lunas (accept_payment). Gunakan tindakan mark_refunded.'
                    );
                }

                if (!$hasOriginalJournal) {
                    // (a) UNBOOKED (late settlement): potong stok + jurnal penjualan + selisih refund gateway yang belum dijurnal
                    $lockedSale->payment_status = 'paid';
                    $lockedSale->save();

                    $this->deductStock($lockedSale);
                    $this->createAccountingJournals($lockedSale);

                    if ($unbookedGatewayRefund > 0.009) {
                        $this->postGatewayRefundMoneyJournals($lockedSale, $unbookedGatewayRefund, 'Refund Parsial Midtrans (Rekonsiliasi)');
                    }

                    $events = [
                        [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'paid', $lockedSale->id],
                        [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_deducted', $lockedSale->id],
                        [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'paid', $lockedSale->id],
                    ];
                } else {
                    // (b) BOOKED (konflik retur manual + refund gateway): stok & jurnal asli sudah ada.
                    // Batasi pembalikan maksimal sebesar sisa nilai transaksi yang belum dibalik (final - retur manual - sudah dijurnal).
                    // Kelebihan di atas batas TIDAK dibukukan diam-diam: tolak 422 + Log::critical + activity.
                    $remainingReversible = round(max(0.0, $saleFinal - $existingManualRefunds - $alreadyJournaled), 2);
                    if ($unbookedGatewayRefund > ($remainingReversible + 0.01)) {
                        return [
                            'status' => 'rejected_excess',
                            'sale' => $lockedSale,
                            'unbooked' => $unbookedGatewayRefund,
                            'remaining_reversible' => $remainingReversible,
                            'excess' => round($unbookedGatewayRefund - $remainingReversible, 2),
                            'existing_manual_refunds' => $existingManualRefunds,
                            'already_journaled' => $alreadyJournaled,
                        ];
                    }

                    $toJournal = round(min($unbookedGatewayRefund, $remainingReversible), 2);
                    if ($toJournal > 0.009) {
                        $this->postGatewayRefundMoneyJournals($lockedSale, $toJournal, 'Refund Parsial Midtrans (Rekonsiliasi)');
                    }

                    // Kembalikan ke status 'paid' (selaras dengan PayoutController/ReportController untuk transaksi dengan refund parsial)
                    $lockedSale->payment_status = 'paid';
                    $lockedSale->save();

                    $events = [
                        [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'paid', $lockedSale->id],
                        [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'paid', $lockedSale->id],
                    ];
                }
            } else {
                // action === 'mark_refunded'
                if (!$hasOriginalJournal) {
                    // (a) UNBOOKED: tandai refunded tanpa jurnal & tanpa pemotongan/restorasi stok
                    $lockedSale->payment_status = 'refunded';
                    $lockedSale->save();

                    $events = [
                        [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'refunded', $lockedSale->id],
                        [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'refunded', $lockedSale->id],
                    ];
                } else {
                    // (b) BOOKED: balik sisa pendapatan/PPN/diskon/bank yang BELUM dibalik (final - retur manual - sudah dijurnal),
                    // kembalikan stok hanya sisa yang belum diretur (idempoten), dan balik sisa HPP jika ada stok yang direstorasi.
                    $remainingToReverse = round(max(0.0, $saleFinal - $existingManualRefunds - $alreadyJournaled), 2);
                    if ($remainingToReverse > 0.009) {
                        $this->postGatewayRefundMoneyJournals(
                            $lockedSale,
                            $remainingToReverse,
                            'Refund Penuh Midtrans (Rekonsiliasi)',
                            true
                        );
                    }

                    $restored = $this->restoreStockIfDeducted($lockedSale);
                    $this->postGatewayRefundCogsJournals($lockedSale);

                    $lockedSale->payment_status = 'refunded';
                    $lockedSale->save();

                    $events = [
                        [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'refunded', $lockedSale->id],
                        [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'refunded', $lockedSale->id],
                    ];
                    if ($restored) {
                        $events[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_restored', $lockedSale->id];
                    }
                }
            }

            if (function_exists('activity')) {
                activity('Sale')
                    ->performedOn($lockedSale)
                    ->causedBy($actor)
                    ->withProperties([
                        'reconciliation_action' => $action,
                        'reconciliation_origin' => $hasOriginalJournal ? 'booked' : 'unbooked',
                        'note' => $cleanNote,
                        'new_payment_status' => $lockedSale->payment_status,
                        'gateway_refunded_amount' => (float) $lockedSale->gateway_refunded_amount,
                        'gateway_refund_journaled_amount' => (float) $lockedSale->gateway_refund_journaled_amount,
                    ])
                    ->log("Rekonsiliasi transaksi #{$lockedSale->id} (" . ($hasOriginalJournal ? 'BOOKED' : 'UNBOOKED') . "): {$action} ({$cleanNote})");
            }

            Log::info('Sale reconciliation resolved', [
                'sale_id' => $lockedSale->id,
                'store_id' => $lockedSale->store_id,
                'origin' => $hasOriginalJournal ? 'booked' : 'unbooked',
                'action' => $action,
                'new_status' => $lockedSale->payment_status,
                'gateway_refunded_amount' => (float) $lockedSale->gateway_refunded_amount,
                'gateway_refund_journaled_amount' => (float) $lockedSale->gateway_refund_journaled_amount,
                'resolved_by' => $actor->id,
                'note' => $cleanNote,
            ]);

            DB::afterCommit(function () use ($lockedSale, $events) {
                StoreBroadcaster::dispatchMany($lockedSale->store_id, $events);
            });

            return [
                'status' => 'resolved',
                'origin' => $hasOriginalJournal ? 'booked' : 'unbooked',
                'sale' => $lockedSale->fresh()->load(['details.product', 'paymentMethod']),
            ];
        });

        if (($result['status'] ?? null) === 'not_needs_reconciliation') {
            return response()->json([
                'message' => 'Transaksi ini tidak berada dalam status perlu rekonsiliasi.',
            ], 422);
        }

        if (($result['status'] ?? null) === 'rejected_excess') {
            $rejectedSale = $result['sale'];
            $excess = (float) $result['excess'];
            $unbooked = (float) $result['unbooked'];
            $remainingReversible = (float) $result['remaining_reversible'];

            Log::critical('[MIDTRANS_RECONCILIATION_OVER_REFUND_EXCESS] accept_payment ditolak pada transaksi BOOKED karena selisih refund gateway melebihi sisa nilai transaksi yang boleh dibalik.', [
                'sale_id' => $rejectedSale->id,
                'store_id' => $rejectedSale->store_id,
                'unbooked_gateway_refund' => $unbooked,
                'remaining_reversible' => $remainingReversible,
                'excess_over_refund' => $excess,
                'existing_manual_refunds' => $result['existing_manual_refunds'],
                'gateway_refund_journaled_amount' => $result['already_journaled'],
                'actor_id' => $actor->id,
                'note' => $cleanNote,
            ]);

            if (function_exists('activity')) {
                activity('Sale')
                    ->performedOn($rejectedSale)
                    ->causedBy($actor)
                    ->withProperties([
                        'reconciliation_action' => $action,
                        'unbooked_gateway_refund' => $unbooked,
                        'remaining_reversible' => $remainingReversible,
                        'excess_over_refund' => $excess,
                        'note' => $cleanNote,
                    ])
                    ->log("Rekonsiliasi accept_payment Sale #{$rejectedSale->id} ditolak: kelebihan over-refund Rp {$excess} melebihi batas sisa Rp {$remainingReversible}.");
            }

            return response()->json([
                'message' => 'Kelebihan refund gateway sebesar Rp ' . number_format($excess, 0, ',', '.') . ' melebihi sisa nilai transaksi yang boleh dibalik (Rp ' . number_format($remainingReversible, 0, ',', '.') . ') setelah memperhitungkan retur manual dan jurnal refund sebelumnya. Gunakan tindakan mark_refunded atau selesaikan selisih lebih secara manual.',
            ], 422);
        }

        $isBooked = ($result['origin'] ?? 'unbooked') === 'booked';
        if ($action === 'accept_payment') {
            $msg = $isBooked
                ? 'Rekonsiliasi diterima (paid); hanya selisih refund gateway yang belum dijurnal yang dibukukan tanpa pemotongan stok ulang.'
                : 'Pembayaran diterima (paid), stok telah dipotong, dan jurnal telah dibukukan.';
        } else {
            $msg = $isBooked
                ? 'Transaksi ditandai telah direfund (refunded); sisa pendapatan/PPN/HPP telah dibalik dan sisa stok yang belum diretur telah dikembalikan.'
                : 'Transaksi ditandai telah direfund (refunded) tanpa pemotongan stok.';
        }

        if ($result['sale'] instanceof Sale) {
            Sale::attachReconciliationMetadata([$result['sale']], true);
        }

        return response()->json([
            'message' => $msg,
            'data' => $result['sale'],
        ]);
    }
}
