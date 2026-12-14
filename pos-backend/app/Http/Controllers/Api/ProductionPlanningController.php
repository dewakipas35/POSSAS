<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreProductionRequest;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Material;
use App\Models\ProductPlanning;
use App\Models\StockMovement;
use App\Scopes\StoreScope;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use App\Models\Production;
use App\Models\Product;
use App\Support\StoreBroadcaster;

class ProductionPlanningController extends Controller
{
    public function index(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint perencanaan produksi hanya tersedia untuk akun toko.');
        }

        $validated = $request->validate([
            'start_date' => 'nullable|date',
            'end_date'   => array_filter([
                'nullable',
                'date',
                $request->filled('start_date') ? 'after_or_equal:start_date' : null,
            ]),
            'status'     => 'nullable|string|max:30',
            'search'     => 'nullable|string|max:100',
        ]);

        $query = Production::with(['product', 'materials.material'])->latest();

        if (!empty($validated['start_date'])) {
            $query->where('created_at', '>=', Carbon::parse($validated['start_date'])->toDateString() . ' 00:00:00');
        }

        if (!empty($validated['end_date'])) {
            $query->where('created_at', '<=', Carbon::parse($validated['end_date'])->toDateString() . ' 23:59:59');
        }

        if (!empty($validated['status'])) {
            $query->where('status', $validated['status']);
        }

        if (isset($validated['search']) && trim($validated['search']) !== '') {
            $search = trim($validated['search']);
            $numericSearch = ltrim($search, '#');
            $query->where(function ($q) use ($search, $numericSearch) {
                if ($numericSearch !== '' && ctype_digit($numericSearch)) {
                    $q->orWhere('id', (int) $numericSearch);
                }
                $q->orWhereHas('product', fn ($pq) => $pq->where('name', 'like', "%{$search}%"));
            });
        }

        return response()->json($query->get());
    }

    // Method ini sudah benar untuk MEMBUAT RENCANA PEMBELIAN
    public function store(StoreProductionRequest $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint perencanaan produksi hanya tersedia untuk akun toko.');
        }

        $validated = $request->validated();

        $production = DB::transaction(function () use ($validated) {
            $totalCost = 0.0;

            // Menggunakan 'materials' sesuai dengan data yang dikirim
            $materialIds = collect($validated['materials'])->pluck('material_id');
            $materials = Material::findMany($materialIds)->keyBy('id');

            foreach ($validated['materials'] as $material) {
                $materialModel = $materials->get($material['material_id']);
                if (!$materialModel) {
                    abort(422, 'Salah satu bahan baku tidak ditemukan atau sudah dihapus.');
                }
                $totalCost = round($totalCost + ((float) $materialModel->cost * (float) $material['quantity_used']), 2);
            }

            $production = Production::create([
                'product_id' => $validated['product_id'],
                'quantity_target' => $validated['quantity_target'],
                'total_cost' => round($totalCost, 2),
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
    public function show(Request $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint perencanaan produksi hanya tersedia untuk akun toko.');
        }

        $production = Production::with(['product', 'materials.material'])->findOrFail($id);
        return response()->json($production);
    }

    public function destroy(Request $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint perencanaan produksi hanya tersedia untuk akun toko.');
        }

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

    public function complete(Request $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint perencanaan produksi hanya tersedia untuk akun toko.');
        }

        $production = DB::transaction(function () use ($id) {
            $prod = Production::lockForUpdate()->findOrFail($id);
            $storeId = $prod->store_id;

            if ($prod->status === 'completed') {
                abort(400, 'Produksi ini sudah diselesaikan.');
            }

            // Pertahankan SoftDeletingScope agar produk hasil produksi yang sudah dihapus ditolak dengan 422
            $finishedGoodQuery = Product::withoutGlobalScope(StoreScope::class)->lockForUpdate();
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
                $materialQuery = Material::withoutGlobalScope(StoreScope::class)->lockForUpdate();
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

                $actualTotalCost = round($actualTotalCost + ((float) $materialModel->cost * $qtyUsed), 2);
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
            $actualTotalCost = round($actualTotalCost, 2);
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
                        'description' => mb_substr("Hasil Produksi {$finishedGood->name} #{$prod->id}", 0, 255),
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
                        'description' => mb_substr("Penggunaan Bahan Baku untuk {$finishedGood->name} #{$prod->id}", 0, 255),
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
