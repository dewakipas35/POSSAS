<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class ProductionMaterial extends Model
{
    use HasFactory;
    protected $table = 'production_materials'; // Nama tabel yang benar
    protected $guarded = [];

    // Relasi ke bahan baku (yang juga merupakan produk)
    public function material() // <-- Diubah dari product() ke material()
    {
        return $this->belongsTo(Material::class, 'material_id');
    }
}
