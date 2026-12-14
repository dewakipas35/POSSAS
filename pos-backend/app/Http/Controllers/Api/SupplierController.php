<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreSupplierRequest;
use App\Http\Requests\UpdateSupplierRequest;
use App\Http\Resources\SupplierResource;
use App\Models\Supplier;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use OpenApi\Annotations as OA;

class SupplierController extends Controller
{
    /**
     * @OA\Get(
     * path="/api/v1/suppliers",
     * summary="Get list of suppliers",
     * tags={"Suppliers"},
     * security={{"bearerAuth":{}}},
     * @OA\Response(response=200, description="Successful operation")
     * )
     */
    public function index()
    {
        return SupplierResource::collection(Supplier::latest()->get());
    }
    /**
     * @OA\Post(
     * path="/api/v1/suppliers",
     * summary="Create a new supplier",
     * tags={"Suppliers"},
     * security={{"bearerAuth":{}}},
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(ref="#/components/schemas/Supplier")
     * ),
     * @OA\Response(response=201, description="Supplier created successfully")
     * )
     */
    public function store(StoreSupplierRequest $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint supplier hanya tersedia untuk akun toko.');
        }

        $supplier = Supplier::create($request->validated());

        StoreBroadcaster::dispatch(
            $supplier->store_id,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'suppliers',
            'created',
            $supplier->id
        );

        return (new SupplierResource($supplier))->response()->setStatusCode(Response::HTTP_CREATED);
    }
    /**
     * @OA\Get(
     * path="/api/v1/suppliers/{id}",
     * summary="Get a single supplier",
     * tags={"Suppliers"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\Response(response=200, description="Successful operation"),
     * @OA\Response(response=404, description="Supplier not found")
     * )
     */
    public function show(Supplier $supplier)
    {
        return new SupplierResource($supplier);
    }
    /**
     * @OA\Put(
     * path="/api/v1/suppliers/{id}",
     * summary="Update an existing supplier",
     * tags={"Suppliers"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(ref="#/components/schemas/Supplier")
     * ),
     * @OA\Response(response=200, description="Supplier updated successfully")
     * )
     */
    public function update(UpdateSupplierRequest $request, Supplier $supplier)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint supplier hanya tersedia untuk akun toko.');
        }

        $supplier->update($request->validated());

        StoreBroadcaster::dispatch(
            $supplier->store_id,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'suppliers',
            'updated',
            $supplier->id
        );

        return new SupplierResource($supplier);
    }
    /**
     * @OA\Delete(
     * path="/api/v1/suppliers/{id}",
     * summary="Delete a supplier",
     * tags={"Suppliers"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\Response(response=204, description="Supplier deleted successfully")
     * )
     */
    public function destroy(Request $request, Supplier $supplier)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint supplier hanya tersedia untuk akun toko.');
        }

        $result = DB::transaction(function () use ($supplier) {
            $locked = Supplier::lockForUpdate()->findOrFail($supplier->id);

            if ($locked->productPlannings()->exists()) {
                return ['error' => 'Tidak bisa menghapus supplier karena sudah memiliki riwayat pembelian.'];
            }

            if (\App\Models\Material::withoutGlobalScopes()->where('supplier_id', $locked->id)->exists()) {
                return ['error' => 'Tidak bisa menghapus supplier karena masih terhubung dengan data bahan baku.'];
            }

            if (\App\Models\PurchaseOrder::withoutGlobalScopes()->where('supplier_id', $locked->id)->exists()) {
                return ['error' => 'Tidak bisa menghapus supplier karena sudah memiliki riwayat purchase order.'];
            }

            $storeId = $locked->store_id;
            $supplierId = $locked->id;
            $locked->delete();

            return ['store_id' => $storeId, 'supplier_id' => $supplierId];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], 422);
        }

        StoreBroadcaster::dispatch(
            $result['store_id'],
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'suppliers',
            'deleted',
            $result['supplier_id']
        );

        return response()->noContent();
    }
}
