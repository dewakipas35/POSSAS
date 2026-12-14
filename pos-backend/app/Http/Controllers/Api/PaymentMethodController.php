<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PaymentMethod;
use App\Models\Sale;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PaymentMethodController extends Controller
{
    public function index()
    {
        return response()->json(PaymentMethod::all());
    }

    public function store(Request $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint metode pembayaran hanya tersedia untuk akun toko.');
        }

        $storeId = Auth::user()?->store_id;

        $validated = $request->validate([
            'name' => [
                'required',
                'string',
                'max:100',
                Rule::unique('payment_methods', 'name')->where(
                    fn ($q) => !empty($storeId) ? $q->where('store_id', $storeId) : $q->whereNull('store_id')
                ),
            ],
            'type' => 'required|in:cash,non-cash',
            'is_active' => 'required|boolean',
        ]);

        // Jangan pernah izinkan tenant memalsukan flag sistem atau payment gateway
        $paymentMethod = PaymentMethod::create([
            'name' => $validated['name'],
            'type' => $validated['type'],
            'is_active' => (bool) $validated['is_active'],
            'is_gateway' => false,
            'is_system' => false,
            'system_code' => null,
        ]);

        StoreBroadcaster::dispatch(
            $paymentMethod->store_id,
            StoreBroadcaster::EVENT_PAYMENT_METHOD_UPDATED,
            'payment_methods',
            'created',
            $paymentMethod->id
        );

        return response()->json($paymentMethod, Response::HTTP_CREATED);
    }

    public function update(Request $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint metode pembayaran hanya tersedia untuk akun toko.');
        }

        $paymentMethod = PaymentMethod::findOrFail($id);
        $storeId = $paymentMethod->store_id ?? Auth::user()?->store_id;

        $validated = $request->validate([
            'name' => [
                'sometimes',
                'required',
                'string',
                'max:100',
                Rule::unique('payment_methods', 'name')
                    ->ignore($paymentMethod->id)
                    ->where(fn ($q) => !empty($storeId) ? $q->where('store_id', $storeId) : $q->whereNull('store_id')),
            ],
            'type' => 'sometimes|required|in:cash,non-cash',
            'is_active' => 'sometimes|required|boolean',
            'is_gateway' => 'sometimes|boolean',
        ]);

        if ($paymentMethod->isSystem()) {
            if (array_key_exists('type', $validated) && strtolower((string) $validated['type']) !== strtolower((string) $paymentMethod->type)) {
                return response()->json([
                    'message' => 'Tipe metode pembayaran sistem bawaan tidak dapat diubah.',
                    'errors' => [
                        'type' => ['Tipe metode pembayaran sistem bawaan tidak dapat diubah.'],
                    ],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            if (array_key_exists('is_gateway', $validated) && (bool) $validated['is_gateway'] !== $paymentMethod->isGateway()) {
                return response()->json([
                    'message' => 'Status payment gateway pada metode pembayaran sistem bawaan tidak dapat diubah.',
                    'errors' => [
                        'is_gateway' => ['Status payment gateway pada metode pembayaran sistem bawaan tidak dapat diubah.'],
                    ],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            // Hanya izinkan ubah nama atau status aktif; jaga type, is_gateway, is_system, system_code tetap utuh
            $updateData = [];
            if (array_key_exists('name', $validated)) {
                $updateData['name'] = $validated['name'];
            }
            if (array_key_exists('is_active', $validated)) {
                $updateData['is_active'] = (bool) $validated['is_active'];
            }
            if (!empty($updateData)) {
                $paymentMethod->update($updateData);
            }
        } else {
            // Kunci perubahan tipe (cash <-> non-cash) untuk metode non-sistem yang sudah pernah dipakai transaksi
            $isChangingType = array_key_exists('type', $validated)
                && strtolower((string) $validated['type']) !== strtolower((string) $paymentMethod->type);
            if (
                $isChangingType
                && Sale::withoutGlobalScopes()->where('payment_method_id', $paymentMethod->id)->exists()
            ) {
                return response()->json([
                    'message' => 'Tipe metode pembayaran tidak dapat diubah karena sudah pernah digunakan dalam transaksi penjualan.',
                    'errors' => [
                        'type' => ['Tipe metode pembayaran tidak dapat diubah karena sudah pernah digunakan dalam transaksi penjualan.'],
                    ],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }

            // Metode non-sistem tidak pernah boleh mengubah flag sistem atau gateway secara sepihak
            $updateData = [];
            if (array_key_exists('name', $validated)) {
                $updateData['name'] = $validated['name'];
            }
            if (array_key_exists('type', $validated)) {
                $updateData['type'] = $validated['type'];
            }
            if (array_key_exists('is_active', $validated)) {
                $updateData['is_active'] = (bool) $validated['is_active'];
            }
            if (!empty($updateData)) {
                $paymentMethod->update($updateData);
            }
        }

        StoreBroadcaster::dispatch(
            $paymentMethod->store_id,
            StoreBroadcaster::EVENT_PAYMENT_METHOD_UPDATED,
            'payment_methods',
            'updated',
            $paymentMethod->id
        );

        return response()->json($paymentMethod->fresh());
    }

    public function destroy(Request $request, $id)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint metode pembayaran hanya tersedia untuk akun toko.');
        }

        $result = DB::transaction(function () use ($id) {
            $locked = PaymentMethod::lockForUpdate()->findOrFail($id);

            if ($locked->isSystem()) {
                return ['error' => 'Metode pembayaran sistem bawaan tidak dapat dihapus.'];
            }

            // Cek apakah ada penjualan yang menggunakan metode ini
            if (Sale::withoutGlobalScopes()->where('payment_method_id', $locked->id)->exists()) {
                return ['error' => 'Tidak dapat menghapus metode pembayaran karena sedang digunakan.'];
            }

            $storeId = $locked->store_id;
            $paymentMethodId = $locked->id;
            $locked->delete();

            return ['store_id' => $storeId, 'payment_method_id' => $paymentMethodId];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        StoreBroadcaster::dispatch(
            $result['store_id'],
            StoreBroadcaster::EVENT_PAYMENT_METHOD_UPDATED,
            'payment_methods',
            'deleted',
            $result['payment_method_id']
        );

        return response()->noContent();
    }
}
