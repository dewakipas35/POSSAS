<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreSupplierRequest;
use App\Http\Requests\UpdateSupplierRequest;
use App\Http\Resources\SupplierResource;
use App\Models\Supplier;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Response;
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
    public function destroy(Supplier $supplier)
    {
        if ($supplier->productPlannings()->exists()) {
            return response()->json(['message' => 'Tidak bisa menghapus supplier karena sudah memiliki riwayat pembelian.'], 422);
        }

        $storeId = $supplier->store_id;
        $supplierId = $supplier->id;
        $supplier->delete();

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'suppliers',
            'deleted',
            $supplierId
        );

        return response()->noContent();
    }
}
