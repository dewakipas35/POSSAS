<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PaymentMethod;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class PaymentMethodController extends Controller
{
    public function index()
    {
        return response()->json(PaymentMethod::all());
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|unique:payment_methods,name',
            'type' => 'required|in:cash,non-cash',
            'is_active' => 'required|boolean',
        ]);

        $paymentMethod = PaymentMethod::create($validated);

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
        $paymentMethod = PaymentMethod::findOrFail($id);
        
        $validated = $request->validate([
            'name' => 'required|string|unique:payment_methods,name,' . $paymentMethod->id,
            'type' => 'required|in:cash,non-cash',
            'is_active' => 'required|boolean',
        ]);

        $paymentMethod->update($validated);

        StoreBroadcaster::dispatch(
            $paymentMethod->store_id,
            StoreBroadcaster::EVENT_PAYMENT_METHOD_UPDATED,
            'payment_methods',
            'updated',
            $paymentMethod->id
        );

        return response()->json($paymentMethod);
    }

    public function destroy($id)
    {
        $paymentMethod = PaymentMethod::findOrFail($id);
        
        // Cek apakah ada penjualan yang menggunakan metode ini
        if (\App\Models\Sale::where('payment_method_id', $paymentMethod->id)->exists()) {
            return response()->json(['message' => 'Tidak dapat menghapus metode pembayaran karena sedang digunakan.'], 422);
        }
        
        $storeId = $paymentMethod->store_id;
        $paymentMethodId = $paymentMethod->id;
        $paymentMethod->delete();

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_PAYMENT_METHOD_UPDATED,
            'payment_methods',
            'deleted',
            $paymentMethodId
        );

        return response()->noContent();
    }
}
