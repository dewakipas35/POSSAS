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

        if ($request->filled('start_date')) {
            $query->where('created_at', '>=', $request->start_date . ' 00:00:00');
        }

        if ($request->filled('end_date')) {
            $query->where('created_at', '<=', $request->end_date . ' 23:59:59');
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
        $deletedMeta = DB::transaction(function () use ($id) {
            $production = Production::lockForUpdate()->findOrFail($id);
            if ($production->status !== 'draft') {
                return null;
            }
            $meta = [
                'store_id' => $production->store_id,
                'id' => $production->id,
            ];
            $production->delete();
            return $meta;
        });

        if ($deletedMeta === null) {
            return response()->json(['message' => 'Tidak bisa membatalkan/menghapus produksi yang sudah diproses.'], 422);
        }

        StoreBroadcaster::dispatch(
            $deletedMeta['store_id'],
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'productions',
            'deleted',
            $deletedMeta['id']
        );

        return response()->noContent();
    }

    public function complete($id)
    {
        $production = DB::transaction(function () use ($id) {
            $prod = Production::lockForUpdate()->findOrFail($id);
            $storeId = $prod->store_id;

            if ($prod->status === 'completed') {
                abort(400, 'Produksi ini sudah diselesaikan.');
            }

            $finishedGoodQuery = Product::withoutGlobalScopes()->lockForUpdate();
            if (!empty($storeId)) {
                $finishedGoodQuery->where('store_id', $storeId);
            }
            $finishedGood = $finishedGoodQuery->find($prod->product_id);
            if (!$finishedGood) {
                abort(422, 'Produk hasil produksi sudah dihapus atau tidak ditemukan pada toko ini.');
            }

            // 1. Validasi & kurangi stok bahan baku dalam urutan material_id deterministik (cegah deadlock AB-BA)
            $actualTotalCost = 0.0;
            $sortedMaterials = $prod->materials->sortBy('material_id');
            foreach ($sortedMaterials as $materialRelation) {
                $materialQuery = Material::withoutGlobalScopes()->lockForUpdate();
                if (!empty($storeId)) {
                    $materialQuery->where('store_id', $storeId);
                }
                $materialModel = $materialQuery->find($materialRelation->material_id);
                if (!$materialModel) {
                    abort(422, 'Salah satu bahan baku produksi sudah dihapus atau tidak ditemukan pada toko ini.');
                }

                $qtyUsed = (float) $materialRelation->quantity_used;
                if ((float) $materialModel->stock < $qtyUsed) {
                    abort(422, "Stok bahan baku {$materialModel->name} tidak cukup (Sisa: {$materialModel->stock}, Butuh: {$materialRelation->quantity_used}).");
                }

                $actualTotalCost += (float) $materialModel->cost * $qtyUsed;
                $materialModel->stock = (float) $materialModel->stock - $qtyUsed;
                $materialModel->save();

                StockMovement::create([
                    'store_id' => $storeId,
                    'stockable_id' => $materialModel->id,
                    'stockable_type' => Material::class,
                    'movement_type' => 'OUT',
                    'quantity' => $materialRelation->quantity_used,
                    'sourceable_id' => $prod->id,
                    'sourceable_type' => Production::class,
                ]);
            }

            // 2. Update status & total_cost produksi aktual
            $prod->total_cost = $actualTotalCost;
            $prod->status = 'completed';
            $prod->save();

            // 3. Tambah stok produk jadi & perbarui HPP-nya menggunakan metode Moving Average Cost (MAC)
            $oldStock = (float) $finishedGood->stock;
            $oldCost = (float) $finishedGood->cost;
            $newQuantity = (float) $prod->quantity_target;
            $effectiveOldStock = max(0.0, $oldStock);
            $macQuantity = $effectiveOldStock + $newQuantity;

            if ($macQuantity > 0) {
                $totalStockValue = ($effectiveOldStock * $oldCost) + $actualTotalCost;
                $finishedGood->cost = $totalStockValue / $macQuantity; // HPP per unit (MAC)
            }
            $finishedGood->stock = $oldStock + $newQuantity;
            $finishedGood->save();

            StockMovement::create([
                'store_id' => $storeId,
                'stockable_id' => $finishedGood->id,
                'stockable_type' => Product::class,
                'movement_type' => 'IN',
                'quantity' => $prod->quantity_target,
                'sourceable_id' => $prod->id,
                'sourceable_type' => Production::class,
            ]);

            // 4. Jurnal Akuntansi Transfer Persediaan (Bahan Baku -> Barang Jadi)
            // Hanya catat jurnal reklasifikasi jika toko memiliki akun sub-persediaan bahan baku terpisah (mis. 1103-BB / 1103.1 / 1103-RM)
            // yang berbeda dari akun Persediaan Barang Jadi (1103), agar tidak membuat debit & kredit identik ke akun 1103 yang sama.
            if ($actualTotalCost > 0) {
                $finishedGoodsAccount = Account::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->where('code', '1103')
                    ->first();

                $rawMaterialAccount = Account::withoutGlobalScopes()
                    ->where('store_id', $storeId)
                    ->whereIn('code', ['1103-BB', '1103.1', '1103-RM'])
                    ->first();

                if ($finishedGoodsAccount && $rawMaterialAccount && $finishedGoodsAccount->id !== $rawMaterialAccount->id) {
                    // Debit: Menambah nilai Stok Barang Jadi
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $finishedGoodsAccount->id,
                        'date' => now(),
                        'debit' => $actualTotalCost,
                        'credit' => 0,
                        'description' => "Hasil Produksi {$finishedGood->name} #{$prod->id}",
                        'journalable_id' => $prod->id,
                        'journalable_type' => Production::class,
                    ]);

                    // Kredit: Mengurangi nilai Stok Bahan Baku
                    JournalEntry::create([
                        'store_id' => $storeId,
                        'account_id' => $rawMaterialAccount->id,
                        'date' => now(),
                        'debit' => 0,
                        'credit' => $actualTotalCost,
                        'description' => "Penggunaan Bahan Baku untuk {$finishedGood->name} #{$prod->id}",
                        'journalable_id' => $prod->id,
                        'journalable_type' => Production::class,
                    ]);
                }
            }

            return $prod;
        }, 3);

        StoreBroadcaster::dispatchMany($production->store_id, [
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'productions', 'completed', $production->id],
            [StoreBroadcaster::EVENT_PRODUCT_UPDATED, 'products', 'production_completed', $production->product_id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'productions', 'completed', $production->id],
        ]);

        return response()->json($production->load(['product', 'materials.material']));
    }
}
