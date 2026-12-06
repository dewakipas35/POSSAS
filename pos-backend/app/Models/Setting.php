<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Setting extends Model
{
    use BelongsToStore;
    use HasFactory;

    // TAMBAHKAN BARIS INI
    protected $guarded = [];
}
