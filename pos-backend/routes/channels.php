<?php

use App\Models\Store;
use App\Models\User;
use Illuminate\Support\Facades\Broadcast;

/*
|--------------------------------------------------------------------------
| Broadcast Channels
|--------------------------------------------------------------------------
|
| Otorisasi ketat multi-tenant untuk Private Channel Laravel Reverb.
| Frontend React + Laravel Echo men-subscribe channel: `store.{storeId}`
| via POST /broadcasting/auth dengan Authorization: Bearer <sanctum-token>.
|
*/

Broadcast::channel('store.{storeId}', function (User $user, int $storeId): bool {
    // Platform owner (Developer) memiliki store_id = null dan berwenang memantau toko yang valid
    if ($user->hasRole('Developer')) {
        return Store::whereKey($storeId)->exists();
    }

    // User toko (Superadmin / Kasir) HANYA boleh mengakses private channel miliknya sendiri
    return ! empty($user->store_id) && (int) $user->store_id === (int) $storeId;
}, ['guards' => ['sanctum']]);
