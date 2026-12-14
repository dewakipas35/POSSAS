<?php

namespace App\Http\Middleware;

use App\Models\Store;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureStoreIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && $user->store_id !== null) {
            $store = Store::find($user->store_id);

            if (!$store || $store->status !== 'active') {
                return response()->json([
                    'message' => 'Akun toko Anda sedang dinonaktifkan atau ditangguhkan. Silakan hubungi pengelola.',
                ], Response::HTTP_FORBIDDEN);
            }
        }

        return $next($request);
    }
}
