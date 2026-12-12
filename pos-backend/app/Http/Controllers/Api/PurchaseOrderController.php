<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StorePurchaseOrderRequest;
use App\Http\Resources\PurchaseOrderResource;
use App\Models\PurchaseOrder;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use App\Models\StockMovement;
use App\Models\Account;
use App\Models\JournalEntry;
use App\Models\Product;
use OpenApi\Annotations as OA;

class PurchaseOrderController extends Controller
{
    /**
     * @OA\Post(
     * path="/api/v1/purchase-orders",
     * summary="Create a new Purchase Order",
     * tags={"Purchase Orders"},
     * security={{"bearerAuth":{}}},
     * @OA\RequestBody(
     * required=true,
     * description="Data for the new Purchase Order",
     * @OA\JsonContent(
     * required={"supplier_id", "details"},
     * @OA\Property(property="supplier_id", type="integer", example=1),
     * @OA\Property(property="notes", type="string", nullable=true),
     * @OA\Property(
     * property="details",
     * type="array",
     * @OA\Items(
     * type="object",
     * required={"product_id", "quantity", "price_per_unit"},
     * @OA\Property(property="product_id", type="integer", example=1),
     * @OA\Property(property="quantity", type="integer", example=10),
     * @OA\Property(property="price_per_unit", type="number", format="float", example=4500)
     * )
     * )
     * )
     * ),
     * @OA\Response(
     * response=201,
     * description="Purchase Order created successfully",
     * @OA\JsonContent(type="object", @OA\Property(property="data", ref="#/components/schemas/PurchaseOrder"))
     * )
     * )
     */
    public function store(StorePurchaseOrderRequest $request)
    {
        $validatedData = $request->validated();

        $purchaseOrder = DB::transaction(function () use ($validatedData, $request) {
            // 1. Buat PO utama
            $po = PurchaseOrder::create([
                'supplier_id' => $validatedData['supplier_id'],
                'user_id' => $request->user()->id,
                'po_number' => 'PO-' . time() . '-' . Str::upper(Str::random(4)),
                'notes' => $validatedData['notes'] ?? null,
                'status' => 'pending',
            ]);

            $totalAmount = 0;

            // 2. Loop dan buat detail PO
            foreach ($validatedData['details'] as $detail) {
                $subtotal = $detail['quantity'] * $detail['price_per_unit'];
                $totalAmount += $subtotal;

                $po->details()->create([
                    'product_id' => $detail['product_id'],
                    'quantity' => $detail['quantity'],
                    'price_per_unit' => $detail['price_per_unit'],
                    'subtotal' => $subtotal,
                ]);
            }

            // 3. Update total amount di PO utama
            $po->total_amount = $totalAmount;
            $po->save();

            return $po;
        });

        // Muat relasi untuk ditampilkan di respons
        $purchaseOrder->load(['supplier', 'user', 'details.product']);
        return (new PurchaseOrderResource($purchaseOrder))
            ->response()
            ->setStatusCode(Response::HTTP_CREATED);
    }
    /**
     * @OA\Post(
     * path="/api/v1/purchase-orders/{id}/receive",
     * summary="Mark a Purchase Order as received",
     * tags={"Purchase Orders"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, description="ID of the Purchase Order", @OA\Schema(type="integer")),
     * @OA\Response(
     * response=200,
     * description="Goods received successfully",
     * @OA\JsonContent(type="object", @OA\Property(property="data", ref="#/components/schemas/PurchaseOrder"))
     * ),
     * @OA\Response(response=400, description="PO has been processed"),
     * @OA\Response(response=404, description="PO not found")
     * )
     */
    public function receive(PurchaseOrder $purchaseOrder)
    {
        // 1. Validasi: Pastikan PO masih berstatus "pending"
        if ($purchaseOrder->status !== 'pending') {
            return response()->json([
                'message' => 'Purchase order ini sudah diproses atau dibatalkan.'
            ], Response::HTTP_BAD_REQUEST); // 400 Bad Request
        }

        DB::transaction(function () use ($purchaseOrder) {
            // 2. Update status PO menjadi "completed"
            $purchaseOrder->status = 'completed';
            $purchaseOrder->save();

            $totalValue = 0;

            // 3. Loop setiap detail produk di dalam PO
            foreach ($purchaseOrder->details as $detail) {
                // 4. Tambah stok produk
                $detail->product->increment('stock', $detail->quantity);
                
                $totalValue += $detail->subtotal;

                // 5. Buat catatan di stock_movements
                StockMovement::create([
                    'store_id' => $purchaseOrder->store_id,
                    'stockable_id' => $detail->product_id,
                    'stockable_type' => Product::class,
                    'movement_type' => 'IN',
                    'quantity' => $detail->quantity,
                    'sourceable_id' => $purchaseOrder->id,
                    'sourceable_type' => PurchaseOrder::class,
                ]);
            }

            // Tambahkan Journal Entries (wajib terikat ke store_id PO)
            $inventoryAccount = Account::withoutGlobalScopes()
                ->where('store_id', $purchaseOrder->store_id)
                ->where('code', '1103')
                ->firstOrFail();
            $cashAccount = Account::withoutGlobalScopes()
                ->where('store_id', $purchaseOrder->store_id)
                ->where('code', '1101')
                ->firstOrFail();

            JournalEntry::create([
                'store_id' => $purchaseOrder->store_id,
                'account_id' => $inventoryAccount->id,
                'date' => now(),
                'debit' => $totalValue,
                'credit' => 0,
                'description' => "Penerimaan Barang PO #{$purchaseOrder->id}",
                'journalable_id' => $purchaseOrder->id,
                'journalable_type' => PurchaseOrder::class,
            ]);

            JournalEntry::create([
                'store_id' => $purchaseOrder->store_id,
                'account_id' => $cashAccount->id,
                'date' => now(),
                'debit' => 0,
                'credit' => $totalValue,
                'description' => "Pembayaran PO #{$purchaseOrder->id}",
                'journalable_id' => $purchaseOrder->id,
                'journalable_type' => PurchaseOrder::class,
            ]);
        });

        // Muat ulang relasi dan kembalikan data PO yang sudah terupdate
        $purchaseOrder->load(['supplier', 'user', 'details.product']);
        return new PurchaseOrderResource($purchaseOrder);
    }
}
