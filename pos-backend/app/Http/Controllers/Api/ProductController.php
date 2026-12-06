<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreProductRequest;
use App\Http\Requests\UpdateProductRequest;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use Illuminate\Http\Response;
use App\Http\Requests\AdjustStockRequest;
use App\Models\StockAdjustment;
use App\Models\StockMovement;
use App\Support\StoreBroadcaster;
use Illuminate\Support\Facades\DB;
use OpenApi\Annotations as OA;

class ProductController extends Controller
{
    /**
     * @OA\Get(
     * path="/api/v1/products",
     * summary="Get list of products",
     * tags={"Products"},
     * security={{"bearerAuth":{}}},
     * @OA\Response(response=200, description="Successful operation"),
     * @OA\Response(response=401, description="Unauthenticated")
     * )
     */
    public function index()
    {

        $products = Product::with('category')->latest()->get();
        return ProductResource::collection($products);
    }
    /**
     * @OA\Post(
     * path="/api/v1/products",
     * summary="Create a new product",
     * tags={"Products"},
     * security={{"bearerAuth":{}}},
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(ref="#/components/schemas/Product")
     * ),
     * @OA\Response(response=201, description="Product created successfully"),
     * @OA\Response(response=422, description="Validation error")
     * )
     */
    public function store(StoreProductRequest $request)
    {
        $validatedData = $request->validated();
        
        if ($request->hasFile('image')) {
            $path = $request->file('image')->store('products', 'public');
            $validatedData['image'] = $path;
        }
        
        $validatedData['stock'] = 0; // Stok awal selalu 0, gunakan fitur Adjust Stock untuk inisialisasi agar tercatat di Jurnal
        $product = Product::create($validatedData);
        $product->load('category');

        StoreBroadcaster::dispatch(
            $product->store_id,
            StoreBroadcaster::EVENT_PRODUCT_UPDATED,
            'products',
            'created',
            $product->id
        );

        return (new ProductResource($product))
            ->response()
            ->setStatusCode(Response::HTTP_CREATED);
    }
    /**
     * @OA\Get(
     * path="/api/v1/products/{id}",
     * summary="Get a single product",
     * tags={"Products"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\Response(response=200, description="Successful operation"),
     * @OA\Response(response=404, description="Product not found")
     * )
     */
    public function show(Product $product)
    {

        return new ProductResource($product->load('category'));
    }
    /**
     * @OA\Put(
     * path="/api/v1/products/{id}",
     * summary="Update an existing product",
     * tags={"Products"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(ref="#/components/schemas/Product")
     * ),
     * @OA\Response(response=200, description="Product updated successfully"),
     * @OA\Response(response=404, description="Product not found")
     * )
     */
    public function update(UpdateProductRequest $request, Product $product)
    {
        $validatedData = $request->validated();
        
        if ($request->hasFile('image')) {
            if ($product->image) {
                \Illuminate\Support\Facades\Storage::disk('public')->delete($product->image);
            }
            $path = $request->file('image')->store('products', 'public');
            $validatedData['image'] = $path;
        }

        $product->update($validatedData);
        $product->load('category');

        StoreBroadcaster::dispatch(
            $product->store_id,
            StoreBroadcaster::EVENT_PRODUCT_UPDATED,
            'products',
            'updated',
            $product->id
        );

        return new ProductResource($product);
    }
    /**
     * @OA\Delete(
     * path="/api/v1/products/{id}",
     * summary="Delete a product",
     * tags={"Products"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\Response(response=204, description="Product deleted successfully"),
     * @OA\Response(response=404, description="Product not found")
     * )
     */
    public function destroy(Product $product)
    {
        if ($product->stock > 0) {
            return response()->json(['message' => 'Tidak bisa menghapus produk yang masih memiliki stok.'], 422);
        }

        if ($product->saleDetails()->exists()) {
            return response()->json(['message' => 'Tidak bisa menghapus produk yang sudah pernah terjual.'], 422);
        }

        if ($product->purchaseDetails()->exists()) {
            return response()->json(['message' => 'Tidak bisa menghapus produk yang memiliki riwayat pembelian.'], 422);
        }

        if (\App\Models\Production::where('product_id', $product->id)->exists()) {
            return response()->json(['message' => 'Tidak bisa menghapus produk yang memiliki riwayat produksi.'], 422);
        }

        $storeId = $product->store_id;
        $productId = $product->id;
        $product->delete();

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_PRODUCT_UPDATED,
            'products',
            'deleted',
            $productId
        );

        return response()->noContent();
    }
    public function adjustStock(AdjustStockRequest $request, $id)
    {
        $validatedData = $request->validated();

        $updatedProduct = DB::transaction(function () use ($validatedData, $id, $request) {
            $product = Product::lockForUpdate()->findOrFail($id);
            $previousStock = $product->stock;
            $newStock = $validatedData['new_stock'];
            $quantityChange = $newStock - $previousStock;

            // 1. Buat catatan penyesuaian
            $adjustment = $product->stockAdjustments()->create([
                'user_id' => $request->user()->id,
                'previous_stock' => $previousStock,
                'new_stock' => $newStock,
                'notes' => $validatedData['notes'],
            ]);

            // 2. Update stok produk
            $product->stock = $newStock;
            $product->save();

            // 3. Buat catatan di stock_movements jika ada perubahan
            if ($quantityChange !== 0) {
                $adjustment->stockMovements()->create([
                    'stockable_id' => $product->id,
                    'stockable_type' => Product::class,
                    'movement_type' => $quantityChange > 0 ? 'IN' : 'OUT',
                    'quantity' => abs($quantityChange), // Kuantitas selalu positif
                ]);
            }

            // 4. Catat Jurnal Akuntansi (Sama seperti Material)
            $storeId = $product->store_id;
            $stockAccount = \App\Models\Account::where('code', '1103')->where('store_id', $storeId)->first() ?? \App\Models\Account::where('code', '1103')->firstOrFail();

            if ($quantityChange < 0) {
                // Rugi/hilang
                $lossAmount = abs($quantityChange) * $product->cost;
                $expenseAccount = \App\Models\Account::where('code', '5102')->where('store_id', $storeId)->first() ?? \App\Models\Account::where('code', '5102')->firstOrFail();

                \App\Models\JournalEntry::create([
                    'account_id' => $expenseAccount->id,
                    'date' => now(),
                    'debit' => $lossAmount,
                    'credit' => 0,
                    'description' => "Penyesuaian Stok: {$product->name}",
                    'journalable_id' => $adjustment->id,
                    'journalable_type' => \App\Models\StockAdjustment::class
                ]);

                \App\Models\JournalEntry::create([
                    'account_id' => $stockAccount->id,
                    'date' => now(),
                    'debit' => 0,
                    'credit' => $lossAmount,
                    'description' => "Penyesuaian Stok: {$product->name}",
                    'journalable_id' => $adjustment->id,
                    'journalable_type' => \App\Models\StockAdjustment::class
                ]);
            } else if ($quantityChange > 0) {
                // Laba/ditemukan
                $gainAmount = $quantityChange * $product->cost;
                $incomeAccount = \App\Models\Account::where('code', '4102')->where('store_id', $storeId)->first() ?? \App\Models\Account::where('code', '4102')->firstOrFail();

                \App\Models\JournalEntry::create([
                    'account_id' => $stockAccount->id,
                    'date' => now(),
                    'debit' => $gainAmount,
                    'credit' => 0,
                    'description' => "Penyesuaian Stok: {$product->name}",
                    'journalable_id' => $adjustment->id,
                    'journalable_type' => \App\Models\StockAdjustment::class
                ]);

                \App\Models\JournalEntry::create([
                    'account_id' => $incomeAccount->id,
                    'date' => now(),
                    'debit' => 0,
                    'credit' => $gainAmount,
                    'description' => "Penyesuaian Stok: {$product->name}",
                    'journalable_id' => $adjustment->id,
                    'journalable_type' => \App\Models\StockAdjustment::class
                ]);
            }

            return $product;
        });

        StoreBroadcaster::dispatchMany($updatedProduct->store_id, [
            [StoreBroadcaster::EVENT_STOCK_UPDATED, 'products', 'adjusted', $updatedProduct->id],
            [StoreBroadcaster::EVENT_PRODUCT_UPDATED, 'products', 'stock_adjusted', $updatedProduct->id],
            [StoreBroadcaster::EVENT_FINANCE_UPDATED, 'journal_entries', 'stock_adjusted', $updatedProduct->id],
        ]);

        return new ProductResource($updatedProduct->load('category'));
    }
}
