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
        if ($user->hasRole('Kasir')) {
            $activeSession = \App\Models\CashierSession::where('user_id', $user->id)->where('status', 'open')->first();
            if (!$activeSession) {
                abort(403, 'Anda belum membuka sesi kasir.');
            }
        }

        $validatedData = $request->validated();

        $saleReturn = DB::transaction(function () use ($validatedData, $request, $sale) {

            // Fix: Kunci baris Sale untuk mencegah race condition retur ganda
            $lockedSale = Sale::lockForUpdate()->findOrFail($sale->id);

            if ($lockedSale->payment_status !== 'paid') {
                abort(422, 'Hanya transaksi penjualan yang sudah berstatus lunas (paid) yang dapat diretur.');
            }

            // Inisialisasi total
            $totalGrossReturnAmount = 0;
            $totalProratedDiscount = 0;
            $totalReturnCost = 0;

            // Buat record SaleReturn terlebih dahulu dengan nilai sementara
            $return = $lockedSale->returns()->create([
                'user_id' => $request->user()->id,
                'total_refund_amount' => 0,
                'notes' => $validatedData['notes'] ?? null,
            ]);

            // Proses setiap item dalam satu loop yang efisien
            foreach ($validatedData['details'] as $item) {
                // Kunci produk untuk update stok
                $product = Product::lockForUpdate()->findOrFail($item['product_id']);
                
                // Ambil detail penjualan asli
                $saleDetail = $lockedSale->details()->where('product_id', $item['product_id'])->first();
                
                if (!$saleDetail) {
                    abort(422, "Produk {$product->name} tidak ada dalam transaksi penjualan ini.");
                }

                // Cek apakah jumlah retur melebihi jumlah beli dikurangi yang sudah diretur sebelumnya
                $alreadyReturned = \App\Models\SaleReturnDetail::whereHas('saleReturn', function($q) use ($lockedSale) {
                    $q->where('sale_id', $lockedSale->id);
                })->where('product_id', $item['product_id'])->sum('quantity');

                if ($item['quantity'] > ($saleDetail->quantity - $alreadyReturned)) {
                    abort(422, "Jumlah retur untuk produk {$product->name} melebihi batas yang diizinkan (Maksimal: " . ($saleDetail->quantity - $alreadyReturned) . ").");
                }

                $originalPrice = $saleDetail->price_per_unit;

                $grossSubtotal = $originalPrice * $item['quantity'];
                
                // Hitung prorata diskon jika penjualan ini menggunakan voucher (cegah refund lebih besar dari yang dibayar)
                $proratedDiscount = 0;
                if ($lockedSale->discount_amount > 0 && $lockedSale->total_amount > 0) {
                    $proratedDiscount = ($grossSubtotal / $lockedSale->total_amount) * $lockedSale->discount_amount;
                }
                
                $netSubtotal = $grossSubtotal - $proratedDiscount;

                // Akumulasi total refund
                $totalGrossReturnAmount += $grossSubtotal;
                $totalProratedDiscount += $proratedDiscount;
                
                // Prioritaskan HPP historis (cost_per_unit) saat penjualan agar akuntansi retur akurat meski harga beli produk berubah
                $unitCost = ($saleDetail && $saleDetail->cost_per_unit !== null && (float) $saleDetail->cost_per_unit > 0)
                    ? (float) $saleDetail->cost_per_unit
                    : (float) ($product->cost ?? 0);
                $totalReturnCost += $unitCost * $item['quantity'];

                // Buat detail retur dengan data lengkap
                $return->details()->create([
                    'product_id' => $item['product_id'],
                    'quantity' => $item['quantity'],
                    'price_per_unit' => $originalPrice,
                    'subtotal' => $netSubtotal,
                ]);

                // Tambah stok produk
                $product->increment('stock', $item['quantity']);

                // Catat pergerakan stok
                StockMovement::create([
                    'store_id' => $lockedSale->store_id,
                    'stockable_id' => $product->id,
                    'stockable_type' => Product::class,
                    'movement_type' => 'IN',
                    'quantity' => $item['quantity'],
                    'sourceable_id' => $return->id,
                    'sourceable_type' => SaleReturn::class,
                ]);
            }
            
            $totalNetReturnAmount = $totalGrossReturnAmount - $totalProratedDiscount;

            // Cegah total retur POS + refund gateway melebihi final_amount transaksi
            $existingManualReturns = (float) $lockedSale->returns()
                ->where('id', '!=', $return->id)
                ->sum('total_refund_amount');
            $gatewayRefunded = (float) ($lockedSale->gateway_refunded_amount ?? 0);
            $maxRefundable = max(0.0, (float) $lockedSale->final_amount - $existingManualReturns - $gatewayRefunded);
            if ($totalNetReturnAmount > ($maxRefundable + 0.01)) {
                abort(422, 'Total refund retur melebihi sisa nominal transaksi yang dapat dikembalikan (sudah memperhitungkan refund gateway).');
            }

            // Setelah loop selesai, update total_refund_amount pada record utama
            $return->total_refund_amount = $totalNetReturnAmount;
            $return->save();

            // Bagian Jurnal Akuntansi — Tentukan akun pengembalian dana secara seragam (Kas 1101 untuk type=cash, Bank 1102 untuk non-cash)
            $paymentMethod = $lockedSale->paymentMethod()->withoutGlobalScopes()->first();
            $isCash = $paymentMethod ? $paymentMethod->isCash() : true;
            $refundAccountCode = $isCash ? '1101' : '1102';
            // Kunci akun kas/bank di dalam transaksi untuk mencegah race condition saldo
            $cashAccount = Account::where('code', $refundAccountCode)->lockForUpdate()->first()
                ?? Account::where('code', '1101')->lockForUpdate()->firstOrFail();
            
            // Validasi saldo
            if ($cashAccount->balance < $totalNetReturnAmount) {
                abort(400, "Saldo akun {$cashAccount->name} tidak mencukupi untuk melakukan retur/refund sebesar Rp " . number_format($totalNetReturnAmount, 0, ',', '.'));
            }

            $revenueAccount = Account::where('code', '4101')->firstOrFail();
            $discountAccount = Account::where('code', '5103')->firstOrFail();
            $taxAccount = Account::where('code', '2102')->firstOrFail();
            $cogsAccount = Account::where('code', '5101')->firstOrFail();
            $stockAccount = Account::where('code', '1103')->firstOrFail();

            // Hitung pemisahan PPN dari total retur secara proporsional dari penjualan asli
            $returnTaxAmount = 0;
            if ($lockedSale->total_amount > 0 && $lockedSale->tax_amount > 0) {
                $returnTaxAmount = round(($totalGrossReturnAmount / $lockedSale->total_amount) * $lockedSale->tax_amount);
            }
            
            $returnGrossRevenue = $totalGrossReturnAmount - $returnTaxAmount;

            // Reverse Pendapatan (Debit)
            JournalEntry::create(['account_id' => $revenueAccount->id, 'date' => now(), 'debit' => $returnGrossRevenue, 'credit' => 0, 'description' => "Retur Penjualan #{$sale->id}", 'journalable_id' => $return->id, 'journalable_type' => SaleReturn::class]);
            // Reverse PPN (Debit)
            JournalEntry::create(['account_id' => $taxAccount->id, 'date' => now(), 'debit' => $returnTaxAmount, 'credit' => 0, 'description' => "Retur PPN Penjualan #{$sale->id}", 'journalable_id' => $return->id, 'journalable_type' => SaleReturn::class]);
            // Kredit Kas (uang keluar untuk refund)
            JournalEntry::create(['account_id' => $cashAccount->id, 'date' => now(), 'debit' => 0, 'credit' => $totalNetReturnAmount, 'description' => "Retur Penjualan #{$sale->id}", 'journalable_id' => $return->id, 'journalable_type' => SaleReturn::class]);
            
            // Reverse Diskon (Kredit)
            if ($totalProratedDiscount > 0) {
                JournalEntry::create(['account_id' => $discountAccount->id, 'date' => now(), 'debit' => 0, 'credit' => $totalProratedDiscount, 'description' => "Retur Diskon Penjualan #{$sale->id}", 'journalable_id' => $return->id, 'journalable_type' => SaleReturn::class]);
            }

            // Reverse HPP
            JournalEntry::create(['account_id' => $stockAccount->id, 'date' => now(), 'debit' => $totalReturnCost, 'credit' => 0, 'description' => "Retur HPP #{$sale->id}", 'journalable_id' => $return->id, 'journalable_type' => SaleReturn::class]);
            JournalEntry::create(['account_id' => $cogsAccount->id, 'date' => now(), 'debit' => 0, 'credit' => $totalReturnCost, 'description' => "Retur HPP #{$sale->id}", 'journalable_id' => $return->id, 'journalable_type' => SaleReturn::class]);

            return $return;
        });

        StoreBroadcaster::dispatchMany($saleReturn->store_id ?? $sale->store_id, [
            [StoreBroadcaster::EVENT_SALE_RETURNED, 'sale_returns', 'created', $saleReturn->id],
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'returned', $saleReturn->id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sale_returns', 'created', $saleReturn->id],
        ]);

        return (new SaleReturnResource($saleReturn->load('details.product')))->response()->setStatusCode(Response::HTTP_CREATED);
    }
}
