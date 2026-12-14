<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreSaleReturnRequest;
use App\Http\Resources\SaleReturnResource;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleReturn;
use App\Models\StockMovement;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

class SaleReturnController extends Controller
{
    public function store(StoreSaleReturnRequest $request, Sale $sale)
    {
        $user = $request->user();
        $validatedData = $request->validated();

        $saleReturn = DB::transaction(function () use ($validatedData, $request, $sale, $user) {
            // Fix: Kunci baris Sale untuk mencegah race condition retur ganda
            $lockedSale = Sale::lockForUpdate()->findOrFail($sale->id);
            $storeId = $lockedSale->store_id;

            $actorOpenSession = \App\Models\CashierSession::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('user_id', $user->id)
                ->where('status', 'open')
                ->lockForUpdate()
                ->first();

            if ($user->hasRole('Kasir') && !$actorOpenSession) {
                abort(403, 'Anda belum membuka sesi kasir.');
            }

            if ($lockedSale->payment_status !== 'paid') {
                abort(422, 'Hanya transaksi penjualan yang sudah berstatus lunas (paid) yang dapat diretur.');
            }

            $returnCashierSessionId = null;
            if ($actorOpenSession) {
                $returnCashierSessionId = $actorOpenSession->id;
            } elseif (!empty($lockedSale->cashier_session_id)) {
                $saleOpenSession = \App\Models\CashierSession::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->where('id', $lockedSale->cashier_session_id)
                    ->where('status', 'open')
                    ->lockForUpdate()
                    ->first();
                if ($saleOpenSession) {
                    $returnCashierSessionId = $saleOpenSession->id;
                }
            }

            // Inisialisasi total
            $totalGrossReturnAmount = 0.0;
            $totalProratedDiscount = 0.0;
            $totalReturnCost = 0.0;

            // Buat record SaleReturn terlebih dahulu dengan nilai sementara (sertakan store_id & cashier_session_id eksplisit)
            $return = $lockedSale->returns()->create([
                'store_id' => $storeId,
                'user_id' => $request->user()->id,
                'cashier_session_id' => $returnCashierSessionId,
                'total_refund_amount' => 0,
                'notes' => $validatedData['notes'] ?? null,
            ]);

            $returnedThisRequest = [];

            // Urutkan details berdasarkan product_id ASC sebelum loop lockForUpdate untuk mencegah deadlock AB-BA
            $sortedDetails = collect($validatedData['details'])
                ->sortBy('product_id')
                ->values()
                ->all();

            // Proses setiap item dalam satu loop yang efisien
            foreach ($sortedDetails as $item) {
                // Kunci produk untuk update stok
                $product = Product::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->lockForUpdate()
                    ->findOrFail($item['product_id']);
                
                // Ambil detail penjualan asli
                $saleDetail = $lockedSale->details()->where('product_id', $item['product_id'])->first();
                
                if (!$saleDetail) {
                    abort(422, "Produk {$product->name} tidak ada dalam transaksi penjualan ini.");
                }

                // Cek apakah jumlah retur melebihi jumlah beli dikurangi yang sudah diretur sebelumnya
                $alreadyReturned = (int) \App\Models\SaleReturnDetail::whereHas('saleReturn', function($q) use ($lockedSale) {
                    $q->where('sale_id', $lockedSale->id);
                })->where('product_id', $item['product_id'])->sum('quantity');

                if ($item['quantity'] > ($saleDetail->quantity - $alreadyReturned)) {
                    abort(422, "Jumlah retur untuk produk {$product->name} melebihi batas yang diizinkan (Maksimal: " . ($saleDetail->quantity - $alreadyReturned) . ").");
                }

                $originalPrice = (float) $saleDetail->price_per_unit;
                $qty = (int) $item['quantity'];
                $returnedThisRequest[$item['product_id']] = ($returnedThisRequest[$item['product_id']] ?? 0) + $qty;

                $grossSubtotal = round($originalPrice * $qty, 2);
                
                // Hitung prorata diskon jika penjualan ini menggunakan voucher (dibulatkan 2 desimal agar Debit === Kredit persis)
                $proratedDiscount = 0.0;
                if ((float) $lockedSale->discount_amount > 0 && (float) $lockedSale->total_amount > 0) {
                    $proratedDiscount = round(($grossSubtotal / (float) $lockedSale->total_amount) * (float) $lockedSale->discount_amount, 2);
                }
                
                $netSubtotal = round($grossSubtotal - $proratedDiscount, 2);

                // Akumulasi total refund
                $totalGrossReturnAmount = round($totalGrossReturnAmount + $grossSubtotal, 2);
                $totalProratedDiscount = round($totalProratedDiscount + $proratedDiscount, 2);
                
                // Prioritaskan HPP historis (cost_per_unit) termasuk nilai sah 0 (cek !== null, bukan > 0)
                $unitCost = ($saleDetail && $saleDetail->cost_per_unit !== null)
                    ? (float) $saleDetail->cost_per_unit
                    : (float) ($product->cost ?? 0);
                $totalReturnCost = round($totalReturnCost + ($unitCost * $qty), 2);

                // Buat detail retur dengan data lengkap
                $return->details()->create([
                    'product_id' => $item['product_id'],
                    'quantity' => $qty,
                    'price_per_unit' => $originalPrice,
                    'subtotal' => $netSubtotal,
                ]);

                // Tambah stok produk
                $product->increment('stock', $qty);

                // Catat pergerakan stok
                StockMovement::create([
                    'store_id' => $storeId,
                    'stockable_id' => $product->id,
                    'stockable_type' => Product::class,
                    'movement_type' => 'IN',
                    'quantity' => $qty,
                    'sourceable_id' => $return->id,
                    'sourceable_type' => SaleReturn::class,
                ]);
            }

            // Bulatkan diskon prorata total & turunkan totalNetReturnAmount dari selisih bulat agar Debit === Kredit hingga sen terakhir
            $totalGrossReturnAmount = round($totalGrossReturnAmount, 2);
            $totalProratedDiscount = round($totalProratedDiscount, 2);
            $totalNetReturnAmount = round($totalGrossReturnAmount - $totalProratedDiscount, 2);

            // Cegah total retur POS + refund gateway melebihi final_amount transaksi
            $existingManualReturns = (float) $lockedSale->returns()
                ->where('id', '!=', $return->id)
                ->sum('total_refund_amount');
            $gatewayRefunded = (float) ($lockedSale->gateway_refunded_amount ?? 0);
            $maxRefundable = round(max(0.0, (float) $lockedSale->final_amount - $existingManualReturns - $gatewayRefunded), 2);

            // Jika seluruh item transaksi sudah diretur habis dan terdapat selisih pembulatan <= Rp 1 (mis. produk harga desimal yang dibulatkan ke rupiah saat checkout),
            // clamp ke maxRefundable sambil menjaga totalGrossReturnAmount = totalNetReturnAmount + totalProratedDiscount.
            if ($totalNetReturnAmount > ($maxRefundable + 0.01)) {
                $allReturnedAfterThis = true;
                foreach ($lockedSale->details as $sd) {
                    $totalRetForProduct = (int) \App\Models\SaleReturnDetail::whereHas('saleReturn', function ($q) use ($lockedSale) {
                        $q->where('sale_id', $lockedSale->id);
                    })->where('product_id', $sd->product_id)->sum('quantity');
                    if ($totalRetForProduct < (int) $sd->quantity) {
                        $allReturnedAfterThis = false;
                        break;
                    }
                }

                if ($allReturnedAfterThis && ($totalNetReturnAmount - $maxRefundable) <= 1.00) {
                    $totalNetReturnAmount = $maxRefundable;
                    $totalGrossReturnAmount = round($totalNetReturnAmount + $totalProratedDiscount, 2);
                } else {
                    abort(422, 'Total refund retur melebihi sisa nominal transaksi yang dapat dikembalikan (sudah memperhitungkan refund gateway).');
                }
            } elseif ($totalNetReturnAmount > $maxRefundable) {
                $totalNetReturnAmount = $maxRefundable;
                $totalGrossReturnAmount = round($totalNetReturnAmount + $totalProratedDiscount, 2);
            }

            // Setelah loop selesai, update total_refund_amount pada record utama
            $return->total_refund_amount = $totalNetReturnAmount;
            $return->save();

            // Bagian Jurnal Akuntansi — Tentukan akun pengembalian dana secara seragam (Kas 1101 untuk type=cash, Bank 1102 untuk non-cash)
            $paymentMethod = $lockedSale->paymentMethod()->withoutGlobalScopes()->first();
            $isCash = $paymentMethod ? $paymentMethod->isCash() : true;
            $refundAccountCode = $isCash ? '1101' : '1102';
            // Kunci akun kas/bank milik store yang sama di dalam transaksi untuk mencegah race condition saldo
            $cashAccount = Account::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('code', $refundAccountCode)
                ->lockForUpdate()
                ->first()
                ?? Account::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->where('code', '1101')
                    ->lockForUpdate()
                    ->firstOrFail();
            
            // Validasi saldo
            if ($totalNetReturnAmount > 0 && $cashAccount->balance < $totalNetReturnAmount) {
                abort(400, "Saldo akun {$cashAccount->name} tidak mencukupi untuk melakukan retur/refund sebesar Rp " . number_format($totalNetReturnAmount, 0, ',', '.'));
            }

            $revenueAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '4101')->firstOrFail();
            $discountAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5103')->firstOrFail();
            $taxAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '2102')->firstOrFail();
            $cogsAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '5101')->firstOrFail();
            $stockAccount = Account::withoutGlobalScopes()->where('store_id', $storeId)->where('code', '1103')->firstOrFail();

            // Hitung pemisahan PPN dari total retur secara proporsional & batasi akumulasi agar tidak melebihi tax_amount transaksi asli
            $returnTaxAmount = 0.0;
            if ((float) $lockedSale->total_amount > 0 && (float) $lockedSale->tax_amount > 0) {
                $priorReturnIds = $lockedSale->returns()->where('id', '!=', $return->id)->pluck('id');
                $alreadyReversedTax = (float) JournalEntry::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->where('account_id', $taxAccount->id)
                    ->where(function ($q) use ($lockedSale, $priorReturnIds) {
                        $q->where(function ($sq) use ($lockedSale) {
                            $sq->where('journalable_type', Sale::class)
                               ->where('journalable_id', $lockedSale->id);
                        });
                        if ($priorReturnIds->isNotEmpty()) {
                            $q->orWhere(function ($sq) use ($priorReturnIds) {
                                $sq->where('journalable_type', SaleReturn::class)
                                   ->whereIn('journalable_id', $priorReturnIds);
                            });
                        }
                    })
                    ->sum('debit');

                $remainingReversibleTax = max(0.0, round((float) $lockedSale->tax_amount - $alreadyReversedTax, 2));
                if ($remainingReversibleTax > 0) {
                    $calcTax = round(($totalGrossReturnAmount / (float) $lockedSale->total_amount) * (float) $lockedSale->tax_amount, 2);
                    $returnTaxAmount = min($remainingReversibleTax, $calcTax, $totalGrossReturnAmount);
                }
            }
            
            $returnGrossRevenue = round($totalGrossReturnAmount - $returnTaxAmount, 2);

            // Reverse Pendapatan (Debit)
            if ($returnGrossRevenue > 0) {
                JournalEntry::create([
                    'store_id' => $storeId,
                    'account_id' => $revenueAccount->id,
                    'date' => now(),
                    'debit' => $returnGrossRevenue,
                    'credit' => 0,
                    'description' => "Retur Penjualan #{$sale->id}",
                    'journalable_id' => $return->id,
                    'journalable_type' => SaleReturn::class,
                ]);
            }
            // Reverse PPN (Debit) hanya jika ada PPN yang dibalik
            if ($returnTaxAmount > 0) {
                JournalEntry::create([
                    'store_id' => $storeId,
                    'account_id' => $taxAccount->id,
                    'date' => now(),
                    'debit' => $returnTaxAmount,
                    'credit' => 0,
                    'description' => "Retur PPN Penjualan #{$sale->id}",
                    'journalable_id' => $return->id,
                    'journalable_type' => SaleReturn::class,
                ]);
            }
            // Kredit Kas/Bank (uang keluar untuk refund)
            if ($totalNetReturnAmount > 0) {
                JournalEntry::create([
                    'store_id' => $storeId,
                    'account_id' => $cashAccount->id,
                    'date' => now(),
                    'debit' => 0,
                    'credit' => $totalNetReturnAmount,
                    'description' => "Retur Penjualan #{$sale->id}",
                    'journalable_id' => $return->id,
                    'journalable_type' => SaleReturn::class,
                ]);
            }
            
            // Reverse Diskon (Kredit)
            if ($totalProratedDiscount > 0) {
                JournalEntry::create([
                    'store_id' => $storeId,
                    'account_id' => $discountAccount->id,
                    'date' => now(),
                    'debit' => 0,
                    'credit' => $totalProratedDiscount,
                    'description' => "Retur Diskon Penjualan #{$sale->id}",
                    'journalable_id' => $return->id,
                    'journalable_type' => SaleReturn::class,
                ]);
            }

            // Reverse HPP hanya jika totalReturnCost > 0
            if ($totalReturnCost > 0) {
                JournalEntry::create([
                    'store_id' => $storeId,
                    'account_id' => $stockAccount->id,
                    'date' => now(),
                    'debit' => $totalReturnCost,
                    'credit' => 0,
                    'description' => "Retur HPP #{$sale->id}",
                    'journalable_id' => $return->id,
                    'journalable_type' => SaleReturn::class,
                ]);
                JournalEntry::create([
                    'store_id' => $storeId,
                    'account_id' => $cogsAccount->id,
                    'date' => now(),
                    'debit' => 0,
                    'credit' => $totalReturnCost,
                    'description' => "Retur HPP #{$sale->id}",
                    'journalable_id' => $return->id,
                    'journalable_type' => SaleReturn::class,
                ]);
            }

            return $return;
        }, 3);

        StoreBroadcaster::dispatchMany($saleReturn->store_id ?? $sale->store_id, [
            [StoreBroadcaster::EVENT_SALE_RETURNED, 'sale_returns', 'created', $saleReturn->id],
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'returned', $saleReturn->id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sale_returns', 'created', $saleReturn->id],
        ]);

        return (new SaleReturnResource($saleReturn->load('details.product')))->response()->setStatusCode(Response::HTTP_CREATED);
    }
}
