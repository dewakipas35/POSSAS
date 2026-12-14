<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Material;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use App\Http\Requests\AdjustStockRequest;
use App\Models\StockMovement;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Support\StoreBroadcaster;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class MaterialController extends Controller
{
    public function index()
    {
        return Material::latest()->get();
    }

    public function store(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint bahan baku hanya tersedia untuk akun toko.');
        }

        $storeId = Auth::user()?->store_id;

        $validated = $request->validate([
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('materials', 'name')->where(
                    fn ($q) => !empty($storeId) ? $q->where('store_id', $storeId) : $q->whereNull('store_id')
                ),
            ],
            'unit' => 'required|string|max:50',
            'cost' => 'required|numeric|min:0|max:999999999999',
        ]);

        // Perbaikan: Stok awal selalu 0, gunakan fitur Adjust Stock agar tercatat Jurnal
        $validated['stock'] = 0;
        $material = Material::create($validated);

        StoreBroadcaster::dispatch(
            $material->store_id,
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'materials',
            'created',
            $material->id
        );

        return response()->json($material, Response::HTTP_CREATED);
    }

    public function show(Material $material)
    {
        return $material;
    }

    public function update(Request $request, Material $material)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint bahan baku hanya tersedia untuk akun toko.');
        }

        $storeId = $material->store_id ?? Auth::user()?->store_id;

        $validated = $request->validate([
            'name' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('materials', 'name')
                    ->ignore($material->id)
                    ->where(fn ($q) => !empty($storeId) ? $q->where('store_id', $storeId) : $q->whereNull('store_id')),
            ],
            'unit' => 'sometimes|required|string|max:50',
            'cost' => 'sometimes|required|numeric|min:0|max:999999999999',
        ]);

        $material->update($validated);

        StoreBroadcaster::dispatch(
            $material->store_id,
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'materials',
            'updated',
            $material->id
        );

        return response()->json($material);
    }

    public function destroy(Request $request, Material $material)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint bahan baku hanya tersedia untuk akun toko.');
        }

        $result = DB::transaction(function () use ($material) {
            $locked = Material::lockForUpdate()->findOrFail($material->id);

            if ((float) $locked->stock !== 0.0) {
                return ['error' => 'Tidak bisa menghapus bahan baku yang masih memiliki stok (stok harus 0).'];
            }

            if (\App\Models\ProductionMaterial::where('material_id', $locked->id)->exists()) {
                return ['error' => 'Tidak bisa menghapus bahan baku yang pernah digunakan dalam riwayat produksi.'];
            }

            if (\App\Models\ProductPlanningDetail::where('purchasable_type', Material::class)
                ->where('purchasable_id', $locked->id)
                ->exists()) {
                return ['error' => 'Tidak bisa menghapus bahan baku yang memiliki riwayat pembelian.'];
            }

            if ($locked->stockMovements()->withoutGlobalScopes()->exists()) {
                return ['error' => 'Tidak bisa menghapus bahan baku yang memiliki riwayat pergerakan stok.'];
            }

            $storeId = $locked->store_id;
            $materialId = $locked->id;
            $locked->delete();

            return ['store_id' => $storeId, 'material_id' => $materialId];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], 422);
        }

        StoreBroadcaster::dispatch(
            $result['store_id'],
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'materials',
            'deleted',
            $result['material_id']
        );

        return response()->noContent();
    }

    public function adjustStock(AdjustStockRequest $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint bahan baku hanya tersedia untuk akun toko.');
        }

        $validatedData = $request->validated();

        $adjustedMaterial = DB::transaction(function () use ($validatedData, $id, $request) {
            $material = Material::lockForUpdate()->findOrFail($id);
            $storeId = $material->store_id;
            $previousStock = (float) $material->stock;
            $newStock = (float) $validatedData['new_stock'];
            $quantityChange = $newStock - $previousStock;

            if ($quantityChange == 0.0) {
                abort(422, 'Stok baru harus berbeda dari stok saat ini.');
            }

            $adjustmentValue = round(abs($quantityChange) * (float) $material->cost, 2);
            if ($adjustmentValue > 9999999999999.99) {
                abort(422, 'Total nilai penyesuaian stok melebihi batas maksimum yang diperbolehkan.');
            }

            $isInitialStock = filter_var($validatedData['is_initial_stock'] ?? false, FILTER_VALIDATE_BOOLEAN)
                || strtolower((string) ($validatedData['adjustment_reason'] ?? '')) === 'initial_stock';

            if ($isInitialStock) {
                $hasMovements = StockMovement::withoutGlobalScopes()
                    ->where('stockable_type', Material::class)
                    ->where('stockable_id', $material->id)
                    ->exists();

                if ($previousStock !== 0.0 || $newStock <= 0.0 || $hasMovements) {
                    abort(422, 'Stok awal bahan baku hanya dapat diatur satu kali saat stok tepat 0, belum memiliki riwayat pergerakan stok, dan stok baru lebih dari 0.');
                }
            }

            $material->update(['stock' => $newStock]);

            $adjustment = \App\Models\StockAdjustment::create([
                'store_id'       => $storeId,
                'product_id'     => null,
                'material_id'    => $material->id,
                'user_id'        => $request->user()->id,
                'previous_stock' => $previousStock,
                'new_stock'      => $newStock,
                'notes'          => $validatedData['notes'] ?? null,
            ]);

            if ($isInitialStock && function_exists('activity')) {
                activity('StockAdjustment')
                    ->performedOn($adjustment)
                    ->causedBy($request->user())
                    ->withProperties([
                        'is_initial_stock' => true,
                        'material_id' => $material->id,
                        'previous_stock' => $previousStock,
                        'new_stock' => $newStock,
                    ])
                    ->log("Input stok awal bahan baku {$material->name}: {$previousStock} -> {$newStock}");
            }

            if ((float) $quantityChange !== 0.0) {
                StockMovement::create([
                    'store_id'        => $storeId,
                    'stockable_id'    => $material->id,
                    'stockable_type'  => get_class($material),
                    'movement_type'   => $quantityChange > 0 ? 'IN' : 'OUT',
                    'quantity'        => abs($quantityChange),
                    'sourceable_id'   => $adjustment->id,
                    'sourceable_type' => get_class($adjustment),
                    'notes'           => $validatedData['notes'] ?? null,
                ]);
            }

            // PERBAIKAN LOGIKA AKUNTANSI (wajib store-scoped, lewati jurnal bernilai 0)
            $stockAccount = Account::withoutGlobalScopes()
                ->where('store_id', $storeId)
                ->where('code', '1103')
                ->firstOrFail();

            if ($quantityChange < 0) {
                // Jika stok berkurang (kerugian/hilang)
                $lossAmount = $adjustmentValue;
                if ($lossAmount > 0) {
                    $expenseAccount = Account::withoutGlobalScopes()
                        ->where('store_id', $storeId)
                        ->where('code', '5102')
                        ->firstOrFail();

                    $lossDescription = mb_substr("Penyesuaian Stok: {$material->name}", 0, 255);

                    // Jurnal Debit: Beban bertambah
                    JournalEntry::create([
                        'store_id'         => $storeId,
                        'account_id'       => $expenseAccount->id,
                        'date'             => now(),
                        'debit'            => $lossAmount,
                        'credit'           => 0,
                        'description'      => $lossDescription,
                        'journalable_id'   => $adjustment->id,
                        'journalable_type' => get_class($adjustment),
                    ]);

                    // Jurnal Kredit: Persediaan berkurang
                    JournalEntry::create([
                        'store_id'         => $storeId,
                        'account_id'       => $stockAccount->id,
                        'date'             => now(),
                        'debit'            => 0,
                        'credit'           => $lossAmount,
                        'description'      => $lossDescription,
                        'journalable_id'   => $adjustment->id,
                        'journalable_type' => get_class($adjustment),
                    ]);
                }
            } elseif ($quantityChange > 0) {
                $creditCode = $isInitialStock ? '3101' : '4102';
                $gainAmount = $adjustmentValue;
                if ($gainAmount > 0) {
                    $creditAccount = Account::withoutGlobalScopes()
                        ->where('store_id', $storeId)
                        ->where('code', $creditCode)
                        ->firstOrFail();

                    $description = mb_substr(
                        $isInitialStock
                            ? "Penyesuaian Stok Awal (Modal): {$material->name}"
                            : "Penyesuaian Stok: {$material->name}",
                        0,
                        255
                    );

                    // Jurnal Debit: Persediaan bertambah
                    JournalEntry::create([
                        'store_id'         => $storeId,
                        'account_id'       => $stockAccount->id,
                        'date'             => now(),
                        'debit'            => $gainAmount,
                        'credit'           => 0,
                        'description'      => $description,
                        'journalable_id'   => $adjustment->id,
                        'journalable_type' => get_class($adjustment),
                    ]);

                    // Jurnal Kredit: Modal Awal (3101) untuk stok awal, atau Pendapatan Lain-lain (4102)
                    JournalEntry::create([
                        'store_id'         => $storeId,
                        'account_id'       => $creditAccount->id,
                        'date'             => now(),
                        'debit'            => 0,
                        'credit'           => $gainAmount,
                        'description'      => $description,
                        'journalable_id'   => $adjustment->id,
                        'journalable_type' => get_class($adjustment),
                    ]);
                }
            }

            return $material;
        });

        StoreBroadcaster::dispatchMany($adjustedMaterial->store_id, [
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'materials', 'adjusted', $adjustedMaterial->id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'journal_entries', 'stock_adjusted', $adjustedMaterial->id],
        ]);

        return response()->json(['message' => 'Stok berhasil disesuaikan.']);
    }
}
