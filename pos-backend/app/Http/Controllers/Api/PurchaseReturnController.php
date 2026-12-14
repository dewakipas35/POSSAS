<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Material;
use App\Models\Product;
use App\Models\ProductPlanning;
use App\Models\PurchaseReturn;
use App\Models\StockMovement;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PurchaseReturnController extends Controller
{
    /**
     * Daftar retur berdasarkan PO tertentu.
     */
    public function index(Request $request, $planningId)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint retur pembelian hanya tersedia untuk akun toko.');
        }

        $planning = ProductPlanning::findOrFail($planningId);
        $returns = PurchaseReturn::with(['details.returnable', 'user'])
            ->where('product_planning_id', $planning->id)
            ->latest()
            ->get();

        return response()->json($returns);
    }

    /**
     * Buat retur pembelian baru.
     */
    public function store(Request $request, $planningId)
    {
        $storeId = $request->user()?->store_id;
        if (empty($storeId)) {
            abort(403, 'Endpoint retur pembelian hanya tersedia untuk akun toko.');
        }

        $accountExists = Rule::exists('accounts', 'id')->where(function ($q) use ($storeId) {
            $q->where('store_id', $storeId);
            (new Account())->scopeLiquidCashOrBank($q);
        });

        $request->validate([
            'notes'             => 'nullable|string|max:1000',
            'account_id'        => ['nullable', 'integer', $accountExists],
            'items'             => 'required|array|min:1',
            'items.*.detail_id' => 'required|integer|distinct',
            'items.*.quantity'  => 'required|numeric|min:0.0001|max:1000000',
        ]);

        $result = DB::transaction(function () use ($request, $planningId) {
            $plan = ProductPlanning::with(['details.purchasable'])
                ->lockForUpdate()
                ->findOrFail($planningId);

            if ($plan->status !== 'completed') {
                abort(422, 'Retur hanya bisa dilakukan untuk PO yang sudah diterima (completed).');
            }

            // Validasi eksistensi detail & urutkan berdasarkan (purchasable_type, purchasable_id) sebelum lockForUpdate (cegah deadlock AB-BA)
            $resolvedItems = [];
            foreach ($request->items as $item) {
                $detail = $plan->details->firstWhere('id', $item['detail_id']);
                if (!$detail) {
                    abort(422, "Detail PO dengan ID {$item['detail_id']} tidak ditemukan dalam PO ini.");
                }
                $resolvedItems[] = [
                    'detail' => $detail,
                    'quantity' => (float) $item['quantity'],
                ];
            }
            usort($resolvedItems, function (array $a, array $b) {
                $keyA = $a['detail']->purchasable_type . ':' . str_pad((string) $a['detail']->purchasable_id, 12, '0', STR_PAD_LEFT);
                $keyB = $b['detail']->purchasable_type . ':' . str_pad((string) $b['detail']->purchasable_id, 12, '0', STR_PAD_LEFT);
                return $keyA <=> $keyB;
            });

            $priorReturnedAmount = round((float) PurchaseReturn::where('product_planning_id', $plan->id)->sum('total_amount'), 2);
            $totalReturnAmount = 0.0;
            $itemsToReturn = [];
            $pendingQtyByItem = [];

            foreach ($resolvedItems as $resolved) {
                $detail = $resolved['detail'];
                $qty = $resolved['quantity'];
                $itemKey = $detail->purchasable_type . ':' . $detail->purchasable_id;

                if ($detail->purchasable_type === Product::class) {
                    if (abs($qty - round($qty)) >= 0.00001 || $qty < 1) {
                        abort(422, 'Kuantitas retur produk jadi harus berupa bilangan bulat minimal 1.');
                    }
                    $qty = (int) round($qty);
                }

                // Hitung total yang sudah pernah diretur + total kuantitas pembelian untuk item ini dalam PO
                $alreadyReturned = (float) \App\Models\PurchaseReturnDetail::whereHas('purchaseReturn', function ($q) use ($plan) {
                    $q->where('product_planning_id', $plan->id)->whereNull('deleted_at');
                })
                ->where('returnable_id', $detail->purchasable_id)
                ->where('returnable_type', $detail->purchasable_type)
                ->sum('quantity');

                $totalPurchasedForItem = (float) $plan->details
                    ->where('purchasable_id', $detail->purchasable_id)
                    ->where('purchasable_type', $detail->purchasable_type)
                    ->sum('quantity');

                $pendingForItem = (float) ($pendingQtyByItem[$itemKey] ?? 0.0);
                $maxReturnable = round(max(0.0, $totalPurchasedForItem - $alreadyReturned - $pendingForItem), 4);
                $lineCap = round((float) $detail->quantity, 4);

                if ($qty > $maxReturnable + 0.00001 || $qty > $lineCap + 0.00001) {
                    $itemName = $detail->purchasable->name ?? 'Item';
                    $effectiveMax = min($maxReturnable, $lineCap);
                    abort(422, "Jumlah retur untuk '{$itemName}' melebihi batas pembelian. Maksimal: {$effectiveMax}.");
                }

                // Verifikasi stok fisik saat ini mencukupi (barang belum terjual habis ke pelanggan)
                $modelClass = $detail->purchasable_type;
                $stockItem = $modelClass::lockForUpdate()->find($detail->purchasable_id);
                if (!$stockItem || (float) $stockItem->stock + 0.00001 < ($qty + $pendingForItem)) {
                    $available = $stockItem ? $stockItem->stock : 0;
                    $itemName = $detail->purchasable->name ?? 'Item';
                    abort(422, "Stok fisik '{$itemName}' tidak mencukupi untuk diretur ke supplier (Sisa stok di toko/gudang: {$available}, Ingin diretur: {$qty}).");
                }

                $pendingQtyByItem[$itemKey] = round($pendingForItem + $qty, 4);
                $subtotal = round($qty * (float) $detail->price_per_unit, 2);
                $totalReturnAmount = round($totalReturnAmount + $subtotal, 2);

                $itemsToReturn[] = [
                    'purchasable_id'   => $detail->purchasable_id,
                    'purchasable_type' => $detail->purchasable_type,
                    'quantity'         => $qty,
                    'price_per_unit'   => $detail->price_per_unit,
                    'subtotal'         => $subtotal,
                ];
            }

            // Clamp selisih pembulatan kecil (<= Rp 1) saat seluruh kuantitas PO telah diretur habis agar hutang 2101 tepat Rp 0
            $totalPurchasedQty = (float) $plan->details->sum('quantity');
            $totalPreviouslyReturnedQty = (float) \App\Models\PurchaseReturnDetail::whereHas('purchaseReturn', function ($q) use ($plan) {
                $q->where('product_planning_id', $plan->id)->whereNull('deleted_at');
            })->sum('quantity');
            $thisReturnQty = (float) collect($itemsToReturn)->sum('quantity');
            $remainingPoAmount = round(max(0.0, (float) $plan->total_amount - $priorReturnedAmount), 2);
            if (($totalPreviouslyReturnedQty + $thisReturnQty) >= ($totalPurchasedQty - 0.0001) && abs($totalReturnAmount - $remainingPoAmount) <= 1.0) {
                $totalReturnAmount = $remainingPoAmount;
            }

            // Buat record PurchaseReturn
            $purchaseReturn = PurchaseReturn::create([
                'return_number'       => 'RET-' . time() . '-' . Str::upper(Str::random(4)),
                'product_planning_id' => $plan->id,
                'user_id'             => $request->user()->id,
                'store_id'            => $plan->store_id,
                'total_amount'        => $totalReturnAmount,
                'notes'               => $request->notes,
            ]);

            foreach ($itemsToReturn as $itemData) {
                // Detail retur
                $purchaseReturn->details()->create([
                    'returnable_id'   => $itemData['purchasable_id'],
                    'returnable_type' => $itemData['purchasable_type'],
                    'quantity'        => $itemData['quantity'],
                    'price_per_unit'  => $itemData['price_per_unit'],
                    'subtotal'        => $itemData['subtotal'],
                ]);

                // Kurangi stok (baris sudah dikunci dengan lockForUpdate dalam urutan deterministik)
                $modelClass = $itemData['purchasable_type'];
                $stockItem = $modelClass::lockForUpdate()->find($itemData['purchasable_id']);
                if ($stockItem) {
                    if ($modelClass === Product::class) {
                        $stockItem->stock = (int) round((float) $stockItem->stock - (int) round($itemData['quantity']));
                    } else {
                        $stockItem->stock = round((float) $stockItem->stock - $itemData['quantity'], 4);
                    }
                    $stockItem->save();

                    // Catat stock movement keluar
                    StockMovement::create([
                        'store_id'       => $plan->store_id,
                        'stockable_id'   => $stockItem->id,
                        'stockable_type' => $modelClass,
                        'movement_type'  => 'OUT',
                        'quantity'       => $itemData['quantity'],
                        'sourceable_id'  => $purchaseReturn->id,
                        'sourceable_type'=> PurchaseReturn::class,
                    ]);
                }
            }

            // ─── Jurnal Akuntansi (lewati bila totalReturnAmount == 0) ───────────────────
            if ($totalReturnAmount > 0) {
                // Kredit Persediaan (1103) — stok berkurang (wajib berasal dari toko PO)
                $stockAccount = Account::withoutGlobalScopes()
                    ->where('store_id', $plan->store_id)
                    ->where('code', '1103')
                    ->firstOrFail();

                JournalEntry::create([
                    'store_id'        => $plan->store_id,
                    'account_id'      => $stockAccount->id,
                    'date'            => now(),
                    'debit'           => 0,
                    'credit'          => $totalReturnAmount,
                    'description'     => mb_substr("Retur Pembelian #{$purchaseReturn->return_number} (PO: {$plan->planning_number})", 0, 255),
                    'journalable_id'  => $purchaseReturn->id,
                    'journalable_type'=> PurchaseReturn::class,
                ]);

                if ($plan->payment_status === 'paid') {
                    // Sudah dibayar → kas masuk kembali (Debit Kas 1101 atau akun penerima yang dipilih)
                    $cashAccount = null;
                    if ($request->filled('account_id')) {
                        $cashAccount = Account::withoutGlobalScopes()
                            ->where('store_id', $plan->store_id)
                            ->find($request->account_id);

                        if (!$cashAccount || !$cashAccount->isLiquidCashOrBank()) {
                            throw ValidationException::withMessages([
                                'account_id' => ['Akun pengembalian kas harus berupa akun Kas atau Bank likuid yang valid milik toko aktif.'],
                            ]);
                        }
                    }
                    if (!$cashAccount) {
                        $cashAccount = Account::withoutGlobalScopes()
                            ->where('store_id', $plan->store_id)
                            ->where('code', '1101')
                            ->firstOrFail();
                    }

                    JournalEntry::create([
                        'store_id'        => $plan->store_id,
                        'account_id'      => $cashAccount->id,
                        'date'            => now(),
                        'debit'           => $totalReturnAmount,
                        'credit'          => 0,
                        'description'     => mb_substr("Pengembalian Kas Retur Pembelian #{$purchaseReturn->return_number} (PO: {$plan->planning_number}) ke {$cashAccount->name}", 0, 255),
                        'journalable_id'  => $purchaseReturn->id,
                        'journalable_type'=> PurchaseReturn::class,
                    ]);
                } else {
                    // Belum dibayar → kurangi hutang (Debit Hutang 2101)
                    $payableAccount = Account::withoutGlobalScopes()
                        ->where('store_id', $plan->store_id)
                        ->where('code', '2101')
                        ->firstOrFail();

                    JournalEntry::create([
                        'store_id'        => $plan->store_id,
                        'account_id'      => $payableAccount->id,
                        'date'            => now(),
                        'debit'           => $totalReturnAmount,
                        'credit'          => 0,
                        'description'     => mb_substr("Pengurangan Hutang Retur Pembelian #{$purchaseReturn->return_number}", 0, 255),
                        'journalable_id'  => $purchaseReturn->id,
                        'journalable_type'=> PurchaseReturn::class,
                    ]);
                }
            }

            if ($plan->payment_status !== 'paid') {
                // Jika seluruh barang dalam PO ini telah diretur, tandai PO otomatis sebagai 'paid' (tidak ada tagihan tersisa)
                $totalAllReturned = round((float) PurchaseReturn::where('product_planning_id', $plan->id)->sum('total_amount'), 2);
                if ($totalAllReturned >= ((float) $plan->total_amount - 0.01)) {
                    $plan->payment_status = 'paid';
                    $plan->save();
                }
            }

            return $purchaseReturn;
        }, 3);

        StoreBroadcaster::dispatchMany($result->store_id, [
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'purchase_returns', 'created', $result->id],
            [StoreBroadcaster::EVENT_PRODUCT_UPDATED, 'products', 'purchase_returned', $result->id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'purchase_returns', 'created', $result->id],
        ]);

        return response()->json($result->load(['details.returnable', 'user']), 201);
    }
}
