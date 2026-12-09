<?php

namespace App\Models;

use App\Traits\BelongsToStore;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class PaymentMethod extends Model
{
    use BelongsToStore;
    use HasFactory;

    public const SYSTEM_CODE_CASH = 'cash';
    public const SYSTEM_CODE_QRIS_MIDTRANS = 'qris_midtrans';

    protected $fillable = [
        'store_id',
        'name',
        'type',
        'is_active',
        'is_gateway',
        'is_system',
        'system_code',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'is_gateway' => 'boolean',
        'is_system' => 'boolean',
    ];

    /**
     * Definisi seragam pembayaran tunai (hanya berdasarkan type === 'cash').
     */
    public function isCash(): bool
    {
        return strtolower((string) $this->type) === 'cash';
    }

    /**
     * Definisi eksplisit metode bayar via payment gateway (Midtrans/QRIS).
     */
    public function isGateway(): bool
    {
        return (bool) $this->is_gateway;
    }

    public function isSystem(): bool
    {
        return (bool) $this->is_system;
    }
}
