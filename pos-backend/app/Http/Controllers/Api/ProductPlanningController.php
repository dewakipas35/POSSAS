<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreProductPlanningRequest;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Material;
use App\Models\Product;
use App\Models\ProductPlanning;
use App\Models\StockMovement;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ProductPlanningController extends Controller
{
    public function index(Request $request)
    {
        $query = ProductPlanning::with(['supplier', 'user', 'details.purchasable', 'returns.details.returnable'])->latest();

        if ($request->filled('start_date') && $request->filled('end_date')) {
            $query->whereBetween('created_at', [
                $request->start_date . ' 00:00:00',
                $request->end_date . ' 23:59:59'
            ]);
        }

        return response()->json($query->get());
    }

    public function store(StoreProductPlanningRequest $request)
    {
        $validated = $request->validated();

        $planning = DB::transaction(function () use ($validated, $request) {
            $totalAmount = 0;
            $detailsToCreate = [];
            $typeMap = [
                'material' => Material::class,
                'product' => Product::class,
            ];

            foreach ($validated['details'] as $detail) {
                $totalAmount += $detail['quantity'] * $detail['price_per_unit'];
                $detailsToCreate[] = [
                    'purchasable_id' => $detail['item_id'],
                    'purchasable_type' => $typeMap[$detail['item_type']],
                    'quantity' => $detail['quantity'],
                    'price_per_unit' => $detail['price_per_unit'],
                    'subtotal' => $detail['quantity'] * $detail['price_per_unit'],
                ];
            }

            $productPlanning = ProductPlanning::create([
                'supplier_id' => $validated['supplier_id'],
                'user_id' => $request->user()->id,
                'planning_number' => 'PLAN-' . time() . '-' . Str::upper(Str::random(4)),
                'notes' => $validated['notes'] ?? null,
                'status' => 'pending',
                'total_amount' => $totalAmount,
            ]);

            $productPlanning->details()->createMany($detailsToCreate);
            return $productPlanning;
        });

        StoreBroadcaster::dispatch(
            $planning->store_id,
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'product_plannings',
            'created',
            $planning->id
        );

        return response()->json($planning->load('details.purchasable'), Response::HTTP_CREATED);
    }
    public function show($id)
    {
        $planning = ProductPlanning::with(['supplier', 'user', 'details.purchasable', 'returns.details.returnable'])->findOrFail($id);
        return response()->json($planning);
    }

    public function destroy($id)
    {
        $planning = ProductPlanning::findOrFail($id);
        if ($planning->status !== 'pending') {
            return response()->json(['message' => 'Tidak bisa membatalkan/menghapus pembelian yang sudah diproses.'], 422);
        }
        $storeId = $planning->store_id;
        $planningId = $planning->id;
        $planning->delete();

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'product_plannings',
            'deleted',
            $planningId
        );

        return response()->noContent();
    }

    public function receive($id)
    {
        $productPlanning = DB::transaction(function () use ($id) {
            $plan = ProductPlanning::lockForUpdate()->findOrFail($id);

            if ($plan->status !== 'pending') {
                abort(400, 'Pembelian ini sudah diproses.');
            }

            $plan->status = 'completed';
            $plan->save();

            foreach ($plan->details as $detail) {
                // Laravel otomatis mengambil model yang benar (Material atau Product)
                $item = $detail->purchasable;
                
                // Fix: Gunakan lockForUpdate untuk mencegah Race Condition saat update stok massal
                $item = get_class($item)::lockForUpdate()->find($item->id);
                
                // Hitung Moving Average Cost (MAC) untuk memperbarui HPP/Harga Beli rata-rata
                $oldStock = $item->stock;
                $oldCost = $item->cost;
                $newQuantity = $detail->quantity;
                $newCostPerUnit = $detail->price_per_unit;
                
                $totalStockValue = ($oldStock * $oldCost) + ($newQuantity * $newCostPerUnit);
                $totalQuantity = $oldStock + $newQuantity;
                
                if ($totalQuantity > 0) {
                    $item->cost = $totalStockValue / $totalQuantity;
                }
                $item->stock = $totalQuantity;
                $item->save();
                // Tambahkan pencatatan Stock Movement
                StockMovement::create([
                    'stockable_id' => $item->id,
                    'stockable_type' => get_class($item),
                    'movement_type' => 'IN',
                    'quantity' => $detail->quantity,
                    'sourceable_id' => $plan->id,
                    'sourceable_type' => ProductPlanning::class,
                ]);
            }

            // Jurnal Akuntansi: Debit Persediaan, Kredit Hutang Usaha
            $stockAccount = Account::withoutGlobalScopes()->where('store_id', $plan->store_id)->where('code', '1103')->first() ?? Account::where('code', '1103')->firstOrFail();
            $payableAccount = Account::withoutGlobalScopes()->where('store_id', $plan->store_id)->where('code', '2101')->first() ?? Account::where('code', '2101')->first();
            
            if ($stockAccount && $payableAccount) {
                JournalEntry::create([
                    'store_id' => $plan->store_id,
                    'account_id' => $stockAccount->id,
                    'date' => now(),
                    'debit' => $plan->total_amount,
                    'credit' => 0,
                    'description' => "Penerimaan Barang #{$plan->planning_number}",
                    'journalable_id' => $plan->id,
                    'journalable_type' => ProductPlanning::class,
                ]);
                JournalEntry::create([
                    'store_id' => $plan->store_id,
                    'account_id' => $payableAccount->id,
                    'date' => now(),
                    'debit' => 0,
                    'credit' => $plan->total_amount,
                    'description' => "Hutang Pembelian #{$plan->planning_number}",
                    'journalable_id' => $plan->id,
                    'journalable_type' => ProductPlanning::class,
                ]);
            }

            return $plan;
        });

        StoreBroadcaster::dispatchMany($productPlanning->store_id, [
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'product_plannings', 'received', $productPlanning->id],
            [StoreBroadcaster::EVENT_PRODUCT_UPDATED, 'products', 'stock_received', $productPlanning->id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'product_plannings', 'received', $productPlanning->id],
        ]);

        return response()->json($productPlanning->load('details.purchasable'));
    }
}
