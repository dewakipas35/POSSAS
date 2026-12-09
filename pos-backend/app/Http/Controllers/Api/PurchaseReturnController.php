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
    public function index($planningId)
    {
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
        $accountExists = Rule::exists('accounts', 'id')->where(function ($q) use ($storeId) {
            if (!empty($storeId)) {
                $q->where('store_id', $storeId);
            }
            $q->where('type', 'Aset')
              ->where('code', '!=', '1103');
        });

        $request->validate([
            'notes'             => 'nullable|string|max:1000',
            'account_id'        => ['nullable', 'integer', $accountExists],
            'items'             => 'required|array|min:1',
            'items.*.detail_id' => 'required|integer|distinct',
            'items.*.quantity'  => 'required|numeric|min:0.0001',
        ]);

        $result = DB::transaction(function () use ($request, $planningId) {
            $plan = ProductPlanning::with(['details.purchasable'])
                ->lockForUpdate()
                ->findOrFail($planningId);

            if ($plan->status !== 'completed') {
                abort(422, 'Retur hanya bisa dilakukan untuk PO yang sudah diterima (completed).');
            }

            $totalReturnAmount = 0;
            $itemsToReturn = [];

            foreach ($request->items as $item) {
                // Cari detail PO berdasarkan ID
                $detail = $plan->details->firstWhere('id', $item['detail_id']);
                if (!$detail) {
                    abort(422, "Detail PO dengan ID {$item['detail_id']} tidak ditemukan dalam PO ini.");
                }

                // Hitung total yang sudah pernah diretur untuk item ini
                $alreadyReturned = \App\Models\PurchaseReturnDetail::whereHas('purchaseReturn', function ($q) use ($plan) {
                    $q->where('product_planning_id', $plan->id)->whereNull('deleted_at');
                })
                ->where('returnable_id', $detail->purchasable_id)
                ->where('returnable_type', $detail->purchasable_type)
                ->sum('quantity');

                $maxReturnable = $detail->quantity - $alreadyReturned;

                if ($item['quantity'] > $maxReturnable) {
                    $itemName = $detail->purchasable->name ?? 'Item';
                    abort(422, "Jumlah retur untuk '{$itemName}' melebihi batas pembelian. Maksimal: {$maxReturnable}.");
                }

                // Verifikasi stok fisik saat ini mencukupi (barang belum terjual habis ke pelanggan)
                $modelClass = $detail->purchasable_type;
                $stockItem = $modelClass::lockForUpdate()->find($detail->purchasable_id);
                if (!$stockItem || $stockItem->stock < $item['quantity']) {
                    $available = $stockItem ? $stockItem->stock : 0;
                    $itemName = $detail->purchasable->name ?? 'Item';
                    abort(422, "Stok fisik '{$itemName}' tidak mencukupi untuk diretur ke supplier (Sisa stok di toko/gudang: {$available}, Ingin diretur: {$item['quantity']}).");
                }

                $subtotal = $item['quantity'] * $detail->price_per_unit;
                $totalReturnAmount += $subtotal;

                $itemsToReturn[] = [
                    'purchasable_id'   => $detail->purchasable_id,
                    'purchasable_type' => $detail->purchasable_type,
                    'quantity'         => $item['quantity'],
                    'price_per_unit'   => $detail->price_per_unit,
                    'subtotal'         => $subtotal,
                ];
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

                // Kurangi stok (dengan lock untuk cegah race condition)
                $modelClass = $itemData['purchasable_type'];
                $stockItem = $modelClass::lockForUpdate()->find($itemData['purchasable_id']);
                if ($stockItem) {
                    $stockItem->stock -= $itemData['quantity'];
                    $stockItem->save();

                    // Catat stock movement keluar
                    StockMovement::create([
                        'stockable_id'   => $stockItem->id,
                        'stockable_type' => $modelClass,
                        'movement_type'  => 'OUT',
                        'quantity'       => $itemData['quantity'],
                        'sourceable_id'  => $purchaseReturn->id,
                        'sourceable_type'=> PurchaseReturn::class,
                    ]);
                }
            }

            // ─── Jurnal Akuntansi ───────────────────────────────────────────────────
            // Kredit Persediaan (1103) — stok berkurang
            $stockAccount = Account::withoutGlobalScopes()
                ->where('store_id', $plan->store_id)
                ->where('code', '1103')
                ->first() ?? Account::where('code', '1103')->firstOrFail();

            JournalEntry::create([
                'store_id'        => $plan->store_id,
                'account_id'      => $stockAccount->id,
                'date'            => now(),
                'debit'           => 0,
                'credit'          => $totalReturnAmount,
                'description'     => "Retur Pembelian #{$purchaseReturn->return_number} (PO: {$plan->planning_number})",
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

                    if (!$cashAccount || $cashAccount->type !== 'Aset' || $cashAccount->code === '1103') {
                        throw ValidationException::withMessages([
                            'account_id' => ['Akun pengembalian kas harus berupa akun Aset kas/bank yang valid milik toko aktif (bukan persediaan 1103).'],
                        ]);
                    }
                }
                if (!$cashAccount) {
                    $cashAccount = Account::withoutGlobalScopes()
                        ->where('store_id', $plan->store_id)
                        ->where('code', '1101')
                        ->first() ?? Account::where('code', '1101')->firstOrFail();
                }

                JournalEntry::create([
                    'store_id'        => $plan->store_id,
                    'account_id'      => $cashAccount->id,
                    'date'            => now(),
                    'debit'           => $totalReturnAmount,
                    'credit'          => 0,
                    'description'     => "Pengembalian Kas Retur Pembelian #{$purchaseReturn->return_number} (PO: {$plan->planning_number}) ke {$cashAccount->name}",
                    'journalable_id'  => $purchaseReturn->id,
                    'journalable_type'=> PurchaseReturn::class,
                ]);
            } else {
                // Belum dibayar → kurangi hutang (Debit Hutang 2101)
                $payableAccount = Account::withoutGlobalScopes()
                    ->where('store_id', $plan->store_id)
                    ->where('code', '2101')
                    ->first() ?? Account::where('code', '2101')->firstOrFail();

                JournalEntry::create([
                    'store_id'        => $plan->store_id,
                    'account_id'      => $payableAccount->id,
                    'date'            => now(),
                    'debit'           => $totalReturnAmount,
                    'credit'          => 0,
                    'description'     => "Pengurangan Hutang Retur Pembelian #{$purchaseReturn->return_number}",
                    'journalable_id'  => $purchaseReturn->id,
                    'journalable_type'=> PurchaseReturn::class,
                ]);

                // Jika seluruh barang dalam PO ini telah diretur, tandai PO otomatis sebagai 'paid' (tidak ada tagihan tersisa)
                $totalAllReturned = PurchaseReturn::where('product_planning_id', $plan->id)->sum('total_amount');
                if ($totalAllReturned >= $plan->total_amount) {
                    $plan->payment_status = 'paid';
                    $plan->save();
                }
            }

            return $purchaseReturn;
        });

        StoreBroadcaster::dispatchMany($result->store_id, [
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'purchase_returns', 'created', $result->id],
            [StoreBroadcaster::EVENT_PRODUCT_UPDATED, 'products', 'purchase_returned', $result->id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'purchase_returns', 'created', $result->id],
        ]);

        return response()->json($result->load(['details.returnable', 'user']), 201);
    }
}
