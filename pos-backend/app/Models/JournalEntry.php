<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class JournalEntry extends Model
{
    use BelongsToStore;
    use HasFactory;
    protected $guarded = [];

    // TAMBAHKAN METHOD INI
    public function account()
    {
        return $this->belongsTo(Account::class);
    }

    public function journalable()
    {
        return $this->morphTo();
    }
}
