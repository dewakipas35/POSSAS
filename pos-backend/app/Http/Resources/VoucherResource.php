<?php

namespace App\Http\Resources;

use App\Models\Voucher;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class VoucherResource extends JsonResource
{
    /**
     * Peta non-atribut untuk menyimpan used_count per instance Voucher tanpa mengotori Eloquent $attributes.
     *
     * @var \WeakMap<Voucher, int>|null
     */
    private static ?\WeakMap $usedCounts = null;

    public static function setUsedCount(Voucher $voucher, int $count): void
    {
        self::$usedCounts ??= new \WeakMap();
        self::$usedCounts[$voucher] = $count;
    }

    public static function getUsedCount(Voucher $voucher): ?int
    {
        return (self::$usedCounts !== null && isset(self::$usedCounts[$voucher]))
            ? self::$usedCounts[$voucher]
            : null;
    }

    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $data = parent::toArray($request);

        $usedCount = $this->resource instanceof Voucher
            ? (self::getUsedCount($this->resource) ?? (isset($this->used_count) ? (int) $this->used_count : 0))
            : (int) ($this->used_count ?? 0);

        $data['used_count'] = $usedCount;

        return $data;
    }
}
