<?php

namespace App\Traits;

use App\Models\Store;
use App\Scopes\StoreScope;
use Illuminate\Support\Facades\Auth;

trait BelongsToStore
{
    /**
     * Boot trait BelongsToStore
     */
    protected static function bootBelongsToStore(): void
    {
        // 1. Terapkan Global Scope filter query otomatis berdasarkan store_id
        static::addGlobalScope(new StoreScope);

        // 2. Saat create data baru, otomatis isi store_id dari user yang sedang login
        static::creating(function ($model) {
            if (Auth::check() && !empty(Auth::user()->store_id) && empty($model->store_id)) {
                $model->store_id = Auth::user()->store_id;
            }
        });
    }

    /**
     * Relasi ke model Store
     */
    public function store()
    {
        return $this->belongsTo(Store::class);
    }
}
