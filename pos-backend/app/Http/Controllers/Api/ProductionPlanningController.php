<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreProductionRequest;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Material;
use App\Models\ProductPlanning;
use App\Models\StockMovement;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use App\Models\Production;
use App\Models\Product;
use App\Support\StoreBroadcaster;

class ProductionPlanningController extends Controller
{
    public function index(Request $request)
    {
        $query = Production::with(['product', 'materials.material'])->latest();

        if ($request->filled('start_date') && $request->filled('end_date')) {
            $query->whereBetween('created_at', [
                $request->start_date . ' 00:00:00',
                $request->end_date . ' 23:59:59'
            ]);
        }

        return response()->json($query->get());
    }

    // Method ini sudah benar untuk MEMBUAT RENCANA PEMBELIAN
    public function store(StoreProductionRequest $request)
    {
        $validated = $request->validated();

        $production = DB::transaction(function () use ($validated) {
            $totalCost = 0;

            // Menggunakan 'materials' sesuai dengan data yang dikirim
            $materialIds = collect($validated['materials'])->pluck('material_id');
            $materials = Material::findMany($materialIds)->keyBy('id');

            foreach ($validated['materials'] as $material) {
                $materialModel = $materials->get($material['material_id']);
                $totalCost += $materialModel->cost * $material['quantity_used'];
            }

            $production = Production::create([
                'product_id' => $validated['product_id'],
                'quantity_target' => $validated['quantity_target'],
                'total_cost' => $totalCost,
                'status' => 'draft',
            ]);

            // Menggunakan relasi 'materials'
            $production->materials()->createMany($validated['materials']);

            return $production;
        });

        StoreBroadcaster::dispatch(
            $production->store_id,
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'productions',
            'created',
            $production->id
        );

        return response()->json($production->load(['product', 'materials.material']), Response::HTTP_CREATED);
    }
    public function show($id)
    {
        $production = Production::with(['product', 'materials.material'])->findOrFail($id);
        return response()->json($production);
    }

    public function destroy($id)
    {
        $production = Production::findOrFail($id);
        if ($production->status !== 'draft') {
            return response()->json(['message' => 'Tidak bisa membatalkan/menghapus produksi yang sudah diproses.'], 422);
        }
        $storeId = $production->store_id;
        $productionId = $production->id;
        $production->delete();

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'productions',
            'deleted',
            $productionId
        );

        return response()->noContent();
    }

    public function complete($id)
    {
        $production = DB::transaction(function () use ($id) {
            $prod = Production::lockForUpdate()->findOrFail($id);

            if ($prod->status === 'completed') {
                abort(400, 'Produksi ini sudah diselesaikan.');
            }

            $finishedGood = Product::lockForUpdate()->findOrFail($prod->product_id);

            // 1. Update status produksi
            $prod->status = 'completed';
            $prod->save();

            // 2. Tambah stok produk jadi & perbarui HPP-nya menggunakan metode Moving Average Cost (Rata-rata Bergerak)
            $oldStock = $finishedGood->stock;
            $oldCost = $finishedGood->cost;
            $newQuantity = $prod->quantity_target;
            $newProductionCost = $prod->total_cost;
            
            $totalStockValue = ($oldStock * $oldCost) + $newProductionCost;
            $totalQuantity = $oldStock + $newQuantity;
            
            $finishedGood->stock = $totalQuantity;
            if ($totalQuantity > 0) {
                $finishedGood->cost = $totalStockValue / $totalQuantity; // HPP per unit (MAC)
            }
            $finishedGood->save();

            StockMovement::create([
                'stockable_id' => $finishedGood->id,
                'stockable_type' => Product::class,
                'movement_type' => 'IN',
                'quantity' => $prod->quantity_target,
                'sourceable_id' => $prod->id,
                'sourceable_type' => Production::class,
            ]);

            // 3. Kurangi stok bahan baku (dengan validasi kecukupan stok)
            foreach ($prod->materials as $materialRelation) {
                $materialModel = Material::lockForUpdate()->findOrFail($materialRelation->material_id);
                if ($materialModel->stock < $materialRelation->quantity_used) {
                    abort(422, "Stok bahan baku {$materialModel->name} tidak cukup (Sisa: {$materialModel->stock}, Butuh: {$materialRelation->quantity_used}).");
                }
                $materialModel->stock -= $materialRelation->quantity_used;
                $materialModel->save();

                StockMovement::create([
                    'stockable_id' => $materialModel->id,
                    'stockable_type' => Material::class,
                    'movement_type' => 'OUT',
                    'quantity' => $materialRelation->quantity_used,
                    'sourceable_id' => $prod->id,
                    'sourceable_type' => Production::class,
                ]);
            }

            // 4. Buat Jurnal Akuntansi Otomatis
            $storeId = \Illuminate\Support\Facades\Auth::user()->store_id;
            $finishedGoodsAccount = Account::where('code', '1103')->where('store_id', $storeId)->first() ?? Account::where('code', '1103')->firstOrFail(); // Nilai Barang Gudang
            $rawMaterialAccount = Account::where('code', '1103')->where('store_id', $storeId)->first() ?? Account::where('code', '1103')->firstOrFail(); // Nilai Barang Gudang

            // Debit: Menambah nilai Stok Barang Jadi
            JournalEntry::create([
                'account_id' => $finishedGoodsAccount->id,
                'date' => now(),
                'debit' => $prod->total_cost,
                'credit' => 0,
                'description' => "Hasil Produksi {$finishedGood->name} #{$prod->id}",
                'journalable_id' => $prod->id,
                'journalable_type' => Production::class,
            ]);

            // Kredit: Mengurangi nilai Stok Bahan Baku
            JournalEntry::create([
                'account_id' => $rawMaterialAccount->id,
                'date' => now(),
                'debit' => 0,
                'credit' => $prod->total_cost,
                'description' => "Penggunaan Bahan Baku untuk {$finishedGood->name} #{$prod->id}",
                'journalable_id' => $prod->id,
                'journalable_type' => Production::class,
            ]);

            return $prod;
        });

        StoreBroadcaster::dispatchMany($production->store_id, [
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'productions', 'completed', $production->id],
            [StoreBroadcaster::EVENT_PRODUCT_UPDATED, 'products', 'production_completed', $production->product_id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'productions', 'completed', $production->id],
        ]);

        return response()->json($production->load(['product', 'materials.material']));
    }
}
