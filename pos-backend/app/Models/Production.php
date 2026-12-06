<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Production extends Model
{
    use BelongsToStore;
    use HasFactory;
    protected $guarded = [];

    // Relasi ke produk jadi yang dihasilkan
    public function product()
    {
        return $this->belongsTo(Product::class, 'product_id');
    }

    // Relasi ke daftar bahan baku yang digunakan
    public function materials()
    {
        return $this->hasMany(ProductionMaterial::class);
    }
}
