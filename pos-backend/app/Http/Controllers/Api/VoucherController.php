<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreVoucherRequest;
use App\Http\Requests\UpdateVoucherRequest;
use App\Http\Resources\VoucherResource;
use App\Models\Sale;
use App\Models\Voucher;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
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
        $vouchers = Voucher::latest()->get();

        if ($vouchers->isNotEmpty()) {
            $storeIds = $vouchers->pluck('store_id')->filter()->unique()->values()->all();
            $codes = $vouchers->pluck('code')->filter()->unique()->values()->all();

            $usageMap = empty($codes)
                ? collect()
                : Sale::withoutGlobalScopes()
                    ->when(!empty($storeIds), fn ($q) => $q->whereIn('store_id', $storeIds))
                    ->whereIn('voucher_code', $codes)
                    ->whereNotIn('payment_status', ['expired', 'cancelled'])
                    ->selectRaw('store_id, voucher_code, COUNT(*) as used_count')
                    ->groupBy('store_id', 'voucher_code')
                    ->get()
                    ->keyBy(fn ($row) => $row->store_id . '|' . $row->voucher_code);

            foreach ($vouchers as $voucher) {
                $key = $voucher->store_id . '|' . $voucher->code;
                VoucherResource::setUsedCount($voucher, (int) ($usageMap->get($key)?->used_count ?? 0));
            }
        }

        return VoucherResource::collection($vouchers);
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
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint voucher hanya tersedia untuk akun toko.');
        }

        $voucher = Voucher::create($request->validated());
        VoucherResource::setUsedCount($voucher, 0);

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
        $usedCount = Sale::withoutGlobalScopes()
            ->where('store_id', $voucher->store_id)
            ->where('voucher_code', $voucher->code)
            ->whereNotIn('payment_status', ['expired', 'cancelled'])
            ->count();
        VoucherResource::setUsedCount($voucher, $usedCount);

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
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint voucher hanya tersedia untuk akun toko.');
        }

        $voucher->update($request->validated());

        $usedCount = Sale::withoutGlobalScopes()
            ->where('store_id', $voucher->store_id)
            ->where('voucher_code', $voucher->code)
            ->whereNotIn('payment_status', ['expired', 'cancelled'])
            ->count();
        VoucherResource::setUsedCount($voucher, $usedCount);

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
    public function destroy(Request $request, Voucher $voucher)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint voucher hanya tersedia untuk akun toko.');
        }

        $result = DB::transaction(function () use ($voucher) {
            $locked = Voucher::lockForUpdate()->findOrFail($voucher->id);

            if (Sale::withoutGlobalScopes()
                ->where('store_id', $locked->store_id)
                ->where('voucher_code', $locked->code)
                ->exists()) {
                return ['error' => 'Tidak bisa menghapus voucher yang sudah pernah digunakan di transaksi.'];
            }

            $storeId = $locked->store_id;
            $voucherId = $locked->id;
            $locked->delete();

            return ['store_id' => $storeId, 'voucher_id' => $voucherId];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], 422);
        }

        StoreBroadcaster::dispatch(
            $result['store_id'],
            StoreBroadcaster::EVENT_DATA_UPDATED,
            'vouchers',
            'deleted',
            $result['voucher_id']
        );

        return response()->noContent();
    }

    public function checkVoucher(Request $request, $code)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint voucher hanya tersedia untuk akun toko.');
        }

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
            $usedCount = Sale::withoutGlobalScopes()
                ->where('store_id', $voucher->store_id)
                ->where('voucher_code', $voucher->code)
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
