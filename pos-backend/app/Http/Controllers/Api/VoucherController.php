<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreVoucherRequest;
use App\Http\Requests\UpdateVoucherRequest;
use App\Http\Resources\VoucherResource;
use App\Models\Voucher;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use OpenApi\Annotations as OA;

class VoucherController extends Controller
{
    /**
     * @OA\Get(
     * path="/api/v1/vouchers",
     * summary="Get list of vouchers",
     * tags={"Vouchers"},
     * security={{"bearerAuth":{}}},
     * @OA\Response(response=200, description="Successful operation")
     * )
     */
    public function index()
    {
        return VoucherResource::collection(Voucher::latest()->get());
    }
    /**
     * @OA\Post(
     * path="/api/v1/vouchers",
     * summary="Create a new voucher",
     * tags={"Vouchers"},
     * security={{"bearerAuth":{}}},
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(ref="#/components/schemas/Voucher")
     * ),
     * @OA\Response(response=201, description="Voucher created successfully")
     * )
     */
    public function store(StoreVoucherRequest $request)
    {
        $voucher = Voucher::create($request->validated());

        StoreBroadcaster::dispatch(
            $voucher->store_id,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'vouchers',
            'created',
            $voucher->id
        );

        return (new VoucherResource($voucher))->response()->setStatusCode(Response::HTTP_CREATED);
    }
    /**
     * @OA\Get(
     * path="/api/v1/vouchers/{id}",
     * summary="Get a single voucher",
     * tags={"Vouchers"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\Response(response=200, description="Successful operation"),
     * @OA\Response(response=404, description="Voucher not found")
     * )
     */
    public function show(Voucher $voucher)
    {
        return new VoucherResource($voucher);
    }
    /**
     * @OA\Put(
     * path="/api/v1/vouchers/{id}",
     * summary="Update an existing voucher",
     * tags={"Vouchers"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(ref="#/components/schemas/Voucher")
     * ),
     * @OA\Response(response=200, description="Voucher updated successfully")
     * )
     */
    public function update(UpdateVoucherRequest $request, Voucher $voucher)
    {
        $voucher->update($request->validated());

        StoreBroadcaster::dispatch(
            $voucher->store_id,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'vouchers',
            'updated',
            $voucher->id
        );

        return new VoucherResource($voucher);
    }
    /**
     * @OA\Delete(
     * path="/api/v1/vouchers/{id}",
     * summary="Delete a voucher",
     * tags={"Vouchers"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\Response(response=204, description="Voucher deleted successfully")
     * )
     */
    public function destroy(Voucher $voucher)
    {
        if (\App\Models\Sale::where('voucher_code', $voucher->code)->exists()) {
            return response()->json(['message' => 'Tidak bisa menghapus voucher yang sudah pernah digunakan di transaksi.'], 422);
        }

        $storeId = $voucher->store_id;
        $voucherId = $voucher->id;
        $voucher->delete();

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'vouchers',
            'deleted',
            $voucherId
        );

        return response()->noContent();
    }

    public function checkVoucher(Request $request, $code)
    {
        $voucher = Voucher::where('code', $code)->first();
        if (!$voucher) {
            return response()->json(['message' => 'Voucher tidak valid atau tidak ditemukan.'], 422);
        }
        if (!$voucher->is_active) {
            return response()->json(['message' => 'Voucher sudah tidak aktif.'], 422);
        }
        if ($voucher->valid_from && now()->lt($voucher->valid_from)) {
            return response()->json(['message' => 'Voucher belum berlaku.'], 422);
        }
        if ($voucher->valid_to && now()->gt($voucher->valid_to)) {
            return response()->json(['message' => 'Voucher sudah kedaluwarsa.'], 422);
        }
        if ($voucher->max_uses !== null) {
            $usedCount = \App\Models\Sale::where('voucher_code', $code)
                ->whereNotIn('payment_status', ['expired', 'cancelled'])
                ->count();
            if ($usedCount >= $voucher->max_uses) {
                return response()->json(['message' => 'Voucher sudah mencapai batas maksimal penggunaan.'], 422);
            }
        }

        $payload = [
            'type' => $voucher->type,
            'value' => (float) $voucher->value,
            'code' => $voucher->code,
        ];

        if ($request->filled('total') && is_numeric($request->input('total'))) {
            $payload['discount_amount'] = $voucher->calculateDiscount((float) $request->input('total'));
        }

        return response()->json(['data' => $payload]);
    }
}
