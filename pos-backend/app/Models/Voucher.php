<?php

namespace App\Models;

use App\Traits\BelongsToStore;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\Activitylog\Traits\LogsActivity;
use Spatie\Activitylog\LogOptions;
use OpenApi\Annotations as OA;

/**
 * @OA\Schema(
 * schema="Voucher",
 * type="object",
 * title="Voucher",
 * @OA\Property(property="id", type="integer", readOnly=true, example=1),
 * @OA\Property(property="code", type="string", example="HEMAT10K"),
 * @OA\Property(property="type", type="string", enum={"fixed", "percent"}, example="fixed"),
 * @OA\Property(property="value", type="number", format="float", example=10000),
 * @OA\Property(property="max_uses", type="integer", nullable=true, example=100),
 * @OA\Property(property="valid_from", type="string", format="date-time", nullable=true),
 * @OA\Property(property="valid_to", type="string", format="date-time", nullable=true),
 * @OA\Property(property="is_active", type="boolean", example=true)
 * )
 */
class Voucher extends Model
{
    use BelongsToStore;
    use HasFactory, SoftDeletes, LogsActivity;
    protected $guarded = [];
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['code', 'type', 'value', 'is_active', 'valid_to'])
            ->setDescriptionForEvent(fn(string $eventName) => "Voucher ini telah di-{$eventName}")
            ->useLogName('Voucher');
    }
    protected $casts = [
        'value' => 'float',
        'valid_from' => 'datetime',
        'valid_to' => 'datetime',
        'is_active' => 'boolean',
    ];

    /**
     * Hitung nominal diskon dalam rupiah penuh (round half up), dibatasi antara 0 dan total belanja.
     * Sumber tunggal perhitungan diskon untuk checkout maupun endpoint pengecekan voucher.
     */
    public function calculateDiscount(float $total): int
    {
        $roundedTotal = max(0, (int) round($total, 0, PHP_ROUND_HALF_UP));
        if ($roundedTotal === 0) {
            return 0;
        }

        if ($this->type === 'fixed') {
            $rawDiscount = (float) $this->value;
        } elseif ($this->type === 'percent') {
            $rawDiscount = $roundedTotal * ((float) $this->value / 100);
        } else {
            return 0;
        }

        $roundedDiscount = (int) round($rawDiscount, 0, PHP_ROUND_HALF_UP);

        return max(0, min($roundedTotal, $roundedDiscount));
    }
}
