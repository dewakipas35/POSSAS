<?php

namespace App\Scopes;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;
use Illuminate\Support\Facades\Auth;

class StoreScope implements Scope
{
    /**
     * Terapkan scope otomatis filter store_id pada setiap query
     */
    public function apply(Builder $builder, Model $model): void
    {
        if (Auth::check()) {
            $user = Auth::user();

            // Jika user terikat dengan toko tertentu (Superadmin Toko / Kasir)
            if (!empty($user->store_id)) {
                $builder->where($model->getTable() . '.store_id', $user->store_id);
            }
        }
    }
}
