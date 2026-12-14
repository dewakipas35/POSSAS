<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreSaleRequest;
use App\Http\Resources\SaleResource;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleReturnDetail;
use App\Models\StockMovement;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use App\Models\Voucher;
use App\Http\Resources\SaleReturnResource;
use App\Models\Setting;

class SaleController extends Controller
{
    public function index(Request $request)
    {
        $validated = $request->validate([
            'search' => 'nullable|string|max:100',
            'per_page' => 'nullable|integer|min:1|max:100',
            'start_date' => 'nullable|date',
            'end_date' => array_values(array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ])),
            'payment_status' => 'nullable|string|max:40',
        ]);

        $query = Sale::with(['details.product', 'user:id,name'])->latest();

        if (!empty($validated['start_date'])) {
            $query->whereDate('created_at', '>=', Carbon::parse($validated['start_date'])->toDateString());
        }

        if (!empty($validated['end_date'])) {
            $query->whereDate('created_at', '<=', Carbon::parse($validated['end_date'])->toDateString());
        }

        if (!empty($validated['payment_status'])) {
            $query->where('payment_status', $validated['payment_status']);
        }

        if (isset($validated['search']) && trim($validated['search']) !== '') {
            $search = trim($validated['search']);
            $numericSearch = ltrim($search, '#');

            $query->where(function ($q) use ($search, $numericSearch) {
                if ($numericSearch !== '' && ctype_digit($numericSearch)) {
                    $q->orWhere('id', (int) $numericSearch);
                }

                $q->orWhere('midtrans_order_id', 'like', "%{$search}%")
                    ->orWhere('voucher_code', 'like', "%{$search}%")
                    ->orWhereHas('user', fn ($u) => $u->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('details.product', fn ($p) => $p->where('name', 'like', "%{$search}%"));
            });
        }

        $perPage = min(max((int) ($validated['per_page'] ?? 20), 1), 100);
        $sales = $query->paginate($perPage);
        $this->attachReturnedQuantities($sales->getCollection());
        Sale::attachReconciliationMetadata($sales->getCollection());

        return SaleResource::collection($sales);
    }

    public function show(Sale $sale)
    {
        $sale->load('details.product');
        $this->attachReturnedQuantities(collect([$sale]));
        Sale::attachReconciliationMetadata([$sale]);

        return new SaleResource($sale);
    }

    /**
     * Pre-agregasi jumlah retur per (sale_id, product_id) dalam 1 query
     * agar SaleDetailResource tidak menjalankan N+1 query per item.
     */
    private function attachReturnedQuantities($sales): void
    {
        $saleIds = $sales->pluck('id')->filter()->values();
        if ($saleIds->isEmpty()) {
            return;
        }

        $returnedMap = SaleReturnDetail::query()
            ->join('sale_returns', 'sale_return_details.sale_return_id', '=', 'sale_returns.id')
            ->whereIn('sale_returns.sale_id', $saleIds)
            ->select(
                'sale_returns.sale_id',
                'sale_return_details.product_id',
                DB::raw('COALESCE(SUM(sale_return_details.quantity), 0) as total_returned')
            )
            ->groupBy('sale_returns.sale_id', 'sale_return_details.product_id')
            ->get()
            ->mapWithKeys(fn ($row) => ["{$row->sale_id}:{$row->product_id}" => (int) $row->total_returned]);

        foreach ($sales as $sale) {
            foreach ($sale->details as $detail) {
                $detail->setAttribute(
                    'returned_quantity',
                    $returnedMap->get("{$sale->id}:{$detail->product_id}", 0)
                );
            }
        }
    }

    public function store(StoreSaleRequest $request)
    {
        $validatedData = $request->validated();
        $isMidtrans = false;

        // Fase A (DB::transaction): validasi stok, lock voucher, buat sale (+ midtrans_order_id untuk Midtrans), lalu COMMIT.
        $sale = DB::transaction(function () use ($validatedData, $request, &$isMidtrans) {
            $productIds = collect($validatedData['details'])->pluck('product_id');
            // Gunakan orderBy('id')->lockForUpdate() agar penguncian baris produk selalu deterministik (cegah deadlock AB-BA)
            $products = Product::whereIn('id', $productIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $totalAmount = 0;
            $totalCost = 0;
            foreach ($validatedData['details'] as $detail) {
                $product = $products->get($detail['product_id']);
                if (!$product) {
                    abort(422, 'Produk tidak ditemukan atau sudah dihapus.');
                }
                if ($product->stock < $detail['quantity']) {
                    abort(422, "Stok {$product->name} tidak cukup.");
                }
                $totalAmount += $product->price * $detail['quantity'];
                $totalCost += $product->cost * $detail['quantity'];
            }
            $totalAmount = (int) round($totalAmount, 0, PHP_ROUND_HALF_UP);

            $voucherCode = isset($validatedData['voucher_code']) ? trim((string) $validatedData['voucher_code']) : null;
            if ($voucherCode === '') {
                $voucherCode = null;
            }
            $discountAmount = 0;
            if ($voucherCode) {
                // Fix: Kunci row voucher untuk mencegah race condition batas penggunaan
                $voucher = Voucher::where('code', $voucherCode)->lockForUpdate()->first();
                if (!$voucher) {
                    abort(422, 'Voucher tidak valid atau tidak ditemukan.');
                }
                // Normalisasi kode voucher ke nilai kanonik dari tabel vouchers
                $voucherCode = $voucher->code;
                if (!$voucher->is_active) {
                    abort(422, 'Voucher sudah tidak aktif.');
                }
                if ($voucher->valid_from && now()->lt($voucher->valid_from)) {
                    abort(422, 'Voucher belum berlaku.');
                }
                if ($voucher->valid_to && now()->gt($voucher->valid_to)) {
                    abort(422, 'Voucher sudah kedaluwarsa.');
                }
                if ($voucher->max_uses !== null) {
                    $usedCount = \App\Models\Sale::where('voucher_code', $voucherCode)
                        ->whereNotIn('payment_status', ['expired', 'cancelled'])
                        ->count();
                    if ($usedCount >= $voucher->max_uses) {
                        abort(422, 'Voucher sudah mencapai batas maksimal penggunaan.');
                    }
                }

                $discountAmount = $voucher->calculateDiscount($totalAmount);
            }

            // Fix: Cegah diskon melebihi total belanja (menghindari total negatif)
            $discountAmount = max(0, min($totalAmount, (int) round($discountAmount, 0, PHP_ROUND_HALF_UP)));
            $finalAmount = (int) ($totalAmount - $discountAmount);

            // Ambil tarif PPN khusus toko ini (mendukung toko non-PPN 0% / custom)
            $store = $request->user()->store;
            $ppnPercentage = ($store && $store->tax_rate_percent !== null) ? (float) $store->tax_rate_percent : 0;
            if ($ppnPercentage > 0) {
                $taxRate = $ppnPercentage / 100;
                $baseAmount = (int) round($finalAmount / (1 + $taxRate), 0, PHP_ROUND_HALF_UP);
                $taxAmount = (int) ($finalAmount - $baseAmount);
            } else {
                $taxAmount = 0;
                $baseAmount = $finalAmount;
            }

            $activeSession = \App\Models\CashierSession::where('user_id', $request->user()->id)
                ->where('status', 'open')
                ->lockForUpdate()
                ->first();
            if (!$activeSession) {
                abort(403, 'Anda belum membuka sesi kasir.');
            }

            $paymentMethod = \App\Models\PaymentMethod::findOrFail($validatedData['payment_method_id']);
            // Deteksi payment gateway HANYA berdasarkan flag eksplisit is_gateway, DAN nominal tagihan > 0
            // (jika diskon/voucher 100% sehingga final_amount == 0, selesaikan langsung sebagai paid tanpa memanggil Midtrans Snap)
            $isMidtrans = $paymentMethod->isGateway() && $finalAmount > 0;
            $paymentStatus = $isMidtrans ? 'pending' : 'paid';

            $sale = Sale::create([
                'user_id' => $request->user()->id,
                'cashier_session_id' => $activeSession->id,
                'payment_method_id' => $validatedData['payment_method_id'],
                'total_amount' => $totalAmount,
                'voucher_code' => $voucherCode,
                'discount_amount' => $discountAmount,
                'tax_amount' => $taxAmount,
                'final_amount' => $finalAmount,
                'payment_status' => $paymentStatus,
            ]);

            if ($isMidtrans) {
                $midtransService = app(\App\Services\MidtransService::class);
                $midtransService->forStore($sale->store_id);
                $sale->midtrans_order_id = 'POS-' . $sale->id . '-' . time();
                $sale->gateway_type = $midtransService->isCustomStore() ? 'store_custom' : 'platform_developer';
                $sale->save();
            }

            $saleDetailsData = [];
            foreach ($validatedData['details'] as $detail) {
                $product = $products->get($detail['product_id']);
                $saleDetailsData[] = [
                    'product_id' => $product->id,
                    'quantity' => $detail['quantity'],
                    'price_per_unit' => $product->price,
                    'cost_per_unit' => $product->cost ?? 0,
                    'subtotal' => $product->price * $detail['quantity']
                ];
            }
            $createdDetails = $sale->details()->createMany($saleDetailsData);

            // Potong stok produk & catat mutasi stok HANYA jika pembayaran sudah lunas (Tunai / Non-Midtrans)
            // Untuk QRIS / Midtrans, pemotongan stok dilakukan saat pembayaran terkonfirmasi berhasil (PAID)
            if (!$isMidtrans) {
                foreach ($createdDetails as $detail) {
                    $product = $products->get($detail->product_id);
                    $product->decrement('stock', $detail->quantity);
                    StockMovement::create([
                        'store_id' => $sale->store_id,
                        'stockable_id' => $product->id,
                        'stockable_type' => Product::class,
                        'movement_type' => 'OUT',
                        'quantity' => $detail['quantity'],
                        'sourceable_id' => $sale->id,
                        'sourceable_type' => Sale::class
                    ]);
                }

                // Untuk non-Midtrans (Tunai / EDC Langsung), buat jurnal akuntansi saat ini juga
                // Definisi seragam pembayaran tunai: HANYA berdasarkan type === 'cash'
                $currentStoreId = $activeSession->user->store_id ?? $request->user()->store_id;
                $targetAccountCode = $paymentMethod->isCash() ? '1101' : '1102';

                // Ambil seluruh akun yang dibutuhkan dalam 1 query (bukan 6 query terpisah)
                $accountsByCode = Account::where('store_id', $currentStoreId)
                    ->whereIn('code', array_unique([$targetAccountCode, '1101', '4101', '5103', '2102', '5101', '1103']))
                    ->get()
                    ->keyBy('code');

                $assetAccount = $accountsByCode->get($targetAccountCode) ?? $accountsByCode->get('1101') ?? Account::where('code', '1101')->where('store_id', $currentStoreId)->firstOrFail();
                $revenueAccount = $accountsByCode->get('4101') ?? Account::where('code', '4101')->where('store_id', $currentStoreId)->firstOrFail();
                $discountAccount = $accountsByCode->get('5103') ?? Account::where('code', '5103')->where('store_id', $currentStoreId)->firstOrFail();
                $taxAccount = $accountsByCode->get('2102') ?? Account::where('code', '2102')->where('store_id', $currentStoreId)->firstOrFail();
                $cogsAccount = $accountsByCode->get('5101') ?? Account::where('code', '5101')->where('store_id', $currentStoreId)->firstOrFail();
                $stockAccount = $accountsByCode->get('1103') ?? Account::where('code', '1103')->where('store_id', $currentStoreId)->firstOrFail();

                $grossRevenue = $totalAmount - $taxAmount;

                if ($finalAmount > 0) {
                    JournalEntry::create([
                        'store_id' => $currentStoreId,
                        'account_id' => $assetAccount->id,
                        'date' => now(),
                        'debit' => $finalAmount,
                        'credit' => 0,
                        'description' => "Penjualan #{$sale->id}",
                        'journalable_id' => $sale->id,
                        'journalable_type' => Sale::class
                    ]);
                }

                if ($discountAmount > 0) {
                    JournalEntry::create([
                        'store_id' => $currentStoreId,
                        'account_id' => $discountAccount->id,
                        'date' => now(),
                        'debit' => $discountAmount,
                        'credit' => 0,
                        'description' => "Diskon Penjualan #{$sale->id}",
                        'journalable_id' => $sale->id,
                        'journalable_type' => Sale::class
                    ]);
                }

                if ($grossRevenue > 0) {
                    JournalEntry::create([
                        'store_id' => $currentStoreId,
                        'account_id' => $revenueAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $grossRevenue,
                        'description' => "Penjualan #{$sale->id}",
                        'journalable_id' => $sale->id,
                        'journalable_type' => Sale::class
                    ]);
                }

                if ($taxAmount > 0) {
                    JournalEntry::create([
                        'store_id' => $currentStoreId,
                        'account_id' => $taxAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $taxAmount,
                        'description' => "PPN Penjualan #{$sale->id}",
                        'journalable_id' => $sale->id,
                        'journalable_type' => Sale::class
                    ]);
                }

                if ($totalCost > 0) {
                    JournalEntry::create([
                        'store_id' => $currentStoreId,
                        'account_id' => $cogsAccount->id,
                        'date' => now(),
                        'debit' => $totalCost,
                        'credit' => 0,
                        'description' => "HPP Penjualan #{$sale->id}",
                        'journalable_id' => $sale->id,
                        'journalable_type' => Sale::class
                    ]);

                    JournalEntry::create([
                        'store_id' => $currentStoreId,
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

            return $sale;
        });

        // Fase B (di luar DB::transaction): panggil Midtrans Snap menggunakan order_id yang sudah committed
        $snapData = null;
        if ($isMidtrans) {
            try {
                $midtransService = app(\App\Services\MidtransService::class);
                $snapData = $midtransService->createSnapTransaction($sale->load('details.product'));
                if (empty($snapData['token']) || empty($snapData['order_id'])) {
                    throw new \RuntimeException('Gateway pembayaran tidak mengembalikan token transaksi yang valid.');
                }
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::error('Gagal generate Midtrans Snap token (sale ditandai cancelled): ' . $e->getMessage(), [
                    'sale_id' => $sale->id,
                    'order_id' => $sale->midtrans_order_id,
                    'store_id' => $sale->store_id ?? null,
                    'user_id' => $request->user()->id ?? null,
                    'voucher_code' => $sale->voucher_code,
                    'reason' => $e->getMessage(),
                ]);

                DB::transaction(function () use ($sale) {
                    $lockedSale = Sale::withoutGlobalScopes()->lockForUpdate()->find($sale->id);
                    if ($lockedSale && $lockedSale->payment_status === 'pending') {
                        $lockedSale->payment_status = 'cancelled';
                        $lockedSale->save();
                    }
                });

                return response()->json([
                    'message' => 'Gagal menghubungi gateway pembayaran Midtrans. Transaksi dibatalkan secara otomatis: ' . ($e->getMessage() ?: 'Gateway pembayaran tidak merespons.'),
                ], Response::HTTP_BAD_GATEWAY);
            }

            try {
                $sale->midtrans_order_id = $snapData['order_id'];
                $sale->midtrans_snap_token = $snapData['token'];
                $sale->gateway_type = $midtransService->isCustomStore() ? 'store_custom' : 'platform_developer';
                $sale->save();
            } catch (\Throwable $saveErr) {
                \Illuminate\Support\Facades\Log::critical('[MIDTRANS_SNAP_TOKEN_PERSIST_FAILED] Snap token berhasil dibuat di Midtrans tetapi gagal disimpan ke database.', [
                    'sale_id' => $sale->id,
                    'order_id' => $snapData['order_id'] ?? $sale->midtrans_order_id,
                    'store_id' => $sale->store_id,
                    'error' => $saveErr->getMessage(),
                ]);
                return response()->json([
                    'message' => 'Token pembayaran dibuat tetapi gagal menyimpan status transaksi. Hubungi admin dengan Order ID: ' . ($snapData['order_id'] ?? $sale->midtrans_order_id),
                ], Response::HTTP_INTERNAL_SERVER_ERROR);
            }
        }

        $sale->snap_data = $snapData;

        $sale->load('details.product', 'paymentMethod');
        foreach ($sale->details as $detail) {
            $detail->setAttribute('returned_quantity', 0);
        }

        $events = [
            [StoreBroadcaster::EVENT_SALE_CREATED, 'sales', 'created', $sale->id],
        ];
        if ($sale->payment_status === 'paid') {
            $events[] = [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'sale_deducted', $sale->id];
            $events[] = [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'sales', 'created', $sale->id];
        }
        StoreBroadcaster::dispatchMany($sale->store_id, $events);

        $responseData = (new SaleResource($sale))->resolve();
        if (!empty($sale->snap_data)) {
            $responseData['snap_data'] = $sale->snap_data;
        }

        return response()->json(['data' => $responseData], Response::HTTP_CREATED);
    }
}
