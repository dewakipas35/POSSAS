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
use App\Scopes\StoreScope;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ProductPlanningController extends Controller
{
    public function index(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint rencana pembelian hanya tersedia untuk akun toko.');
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

        $query = ProductPlanning::with(['supplier', 'user', 'details.purchasable', 'returns.details.returnable'])->latest();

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
            $query->where(function ($q) use ($search) {
                $q->where('planning_number', 'like', "%{$search}%")
                    ->orWhere('notes', 'like', "%{$search}%")
                    ->orWhereHas('supplier', fn ($sq) => $sq->where('name', 'like', "%{$search}%"));
            });
        }

        return response()->json($query->get());
    }

    public function store(StoreProductPlanningRequest $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint rencana pembelian hanya tersedia untuk akun toko.');
        }

        $validated = $request->validated();

        $planning = DB::transaction(function () use ($validated, $request) {
            $totalAmount = 0;
            $detailsToCreate = [];
            $typeMap = [
                'material' => Material::class,
                'product' => Product::class,
            ];

            foreach ($validated['details'] as $detail) {
                $subtotal = round((float) $detail['quantity'] * (float) $detail['price_per_unit'], 2);
                $totalAmount = round($totalAmount + $subtotal, 2);
                $detailsToCreate[] = [
                    'purchasable_id' => $detail['item_id'],
                    'purchasable_type' => $typeMap[$detail['item_type']],
                    'quantity' => $detail['quantity'],
                    'price_per_unit' => $detail['price_per_unit'],
                    'subtotal' => $subtotal,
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
    public function show(Request $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint rencana pembelian hanya tersedia untuk akun toko.');
        }

        $planning = ProductPlanning::with(['supplier', 'user', 'details.purchasable', 'returns.details.returnable'])->findOrFail($id);
        return response()->json($planning);
    }

    public function destroy(Request $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint rencana pembelian hanya tersedia untuk akun toko.');
        }

        $deletedMeta = DB::transaction(function () use ($id) {
            $planning = ProductPlanning::lockForUpdate()->findOrFail($id);
            if ($planning->status !== 'pending') {
                return null;
            }

            $meta = [
                'store_id' => $planning->store_id,
                'id' => $planning->id,
            ];
            $planning->delete();

            return $meta;
        });

        if ($deletedMeta === null) {
            return response()->json(['message' => 'Tidak bisa membatalkan/menghapus pembelian yang sudah diproses.'], 422);
        }

        StoreBroadcaster::dispatch(
            $deletedMeta['store_id'],
            StoreBroadcaster::EVENT_STOCK_UPDATED,
            'product_plannings',
            'deleted',
            $deletedMeta['id']
        );

        return response()->noContent();
    }

    public function receive(Request $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint rencana pembelian hanya tersedia untuk akun toko.');
        }

        $productPlanning = DB::transaction(function () use ($id) {
            $plan = ProductPlanning::lockForUpdate()->findOrFail($id);

            if ($plan->status !== 'pending') {
                abort(400, 'Pembelian ini sudah diproses.');
            }

            $plan->status = 'completed';
            $plan->save();

            // Urutkan detail berdasarkan (purchasable_type, purchasable_id) sebelum lockForUpdate agar bebas deadlock AB-BA
            $sortedDetails = $plan->details->sortBy(
                fn ($d) => $d->purchasable_type . ':' . str_pad((string) $d->purchasable_id, 12, '0', STR_PAD_LEFT)
            );

            foreach ($sortedDetails as $detail) {
                // Pertahankan SoftDeletingScope agar produk yang sudah di-soft-delete ditolak dengan 422
                $modelClass = $detail->purchasable_type;
                if (!$modelClass || !in_array($modelClass, [Product::class, Material::class], true)) {
                    abort(422, 'Salah satu produk atau bahan baku dalam PO ini tidak valid.');
                }

                $item = $modelClass::withoutGlobalScope(StoreScope::class)
                    ->where('store_id', $plan->store_id)
                    ->lockForUpdate()
                    ->find($detail->purchasable_id);
                if (!$item) {
                    abort(422, 'Salah satu produk atau bahan baku dalam PO ini sudah dihapus sehingga penerimaan tidak dapat diproses.');
                }

                // Hitung Moving Average Cost (MAC) untuk memperbarui HPP/Harga Beli rata-rata
                // Lindungi rumus MAC jika stok sebelumnya negatif (clamp ke 0 agar biaya tidak menjadi negatif/NaN)
                $oldStock = (float) $item->stock;
                $oldCost = (float) $item->cost;
                $newQuantity = (float) $detail->quantity;
                $newCostPerUnit = (float) $detail->price_per_unit;

                $effectiveOldStock = max(0.0, $oldStock);
                $macQuantity = $effectiveOldStock + $newQuantity;

                if ($macQuantity > 0) {
                    $totalStockValue = ($effectiveOldStock * $oldCost) + ($newQuantity * $newCostPerUnit);
                    $item->cost = $totalStockValue / $macQuantity;
                }

                $item->stock = $oldStock + $newQuantity;
                $item->save();

                // Tambahkan pencatatan Stock Movement
                StockMovement::create([
                    'store_id' => $plan->store_id,
                    'stockable_id' => $item->id,
                    'stockable_type' => $modelClass,
                    'movement_type' => 'IN',
                    'quantity' => $detail->quantity,
                    'sourceable_id' => $plan->id,
                    'sourceable_type' => ProductPlanning::class,
                ]);
            }

            // Jurnal Akuntansi: Debit Persediaan, Kredit Hutang Usaha (wajib dari toko PO; tandai paid & lewati jurnal bila total Rp 0)
            $totalAmount = round((float) $plan->total_amount, 2);
            if ($totalAmount <= 0) {
                $plan->payment_status = 'paid';
                $plan->save();
            } else {
                $stockAccount = Account::withoutGlobalScopes()->where('store_id', $plan->store_id)->where('code', '1103')->firstOrFail();
                $payableAccount = Account::withoutGlobalScopes()->where('store_id', $plan->store_id)->where('code', '2101')->firstOrFail();

                JournalEntry::create([
                    'store_id' => $plan->store_id,
                    'account_id' => $stockAccount->id,
                    'date' => now(),
                    'debit' => $totalAmount,
                    'credit' => 0,
                    'description' => mb_substr("Penerimaan Barang #{$plan->planning_number}", 0, 255),
                    'journalable_id' => $plan->id,
                    'journalable_type' => ProductPlanning::class,
                ]);
                JournalEntry::create([
                    'store_id' => $plan->store_id,
                    'account_id' => $payableAccount->id,
                    'date' => now(),
                    'debit' => 0,
                    'credit' => $totalAmount,
                    'description' => mb_substr("Hutang Pembelian #{$plan->planning_number}", 0, 255),
                    'journalable_id' => $plan->id,
                    'journalable_type' => ProductPlanning::class,
                ]);
            }

            return $plan;
        }, 3);

        StoreBroadcaster::dispatchMany($productPlanning->store_id, [
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'product_plannings', 'received', $productPlanning->id],
            [StoreBroadcaster::EVENT_PRODUCT_UPDATED, 'products', 'stock_received', $productPlanning->id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'product_plannings', 'received', $productPlanning->id],
        ]);

        return response()->json($productPlanning->load('details.purchasable'));
    }
}
