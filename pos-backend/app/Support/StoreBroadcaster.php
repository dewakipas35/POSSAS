<?php

namespace App\Support;

use App\Events\StoreDataUpdated;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class StoreBroadcaster
{
    public const EVENT_PRODUCT_UPDATED = 'product.updated';
    public const EVENT_STOCK_UPDATED = 'stock.updated';
    public const EVENT_CATEGORY_UPDATED = 'category.updated';
    public const EVENT_PAYMENT_METHOD_UPDATED = 'payment-method.updated';
    public const EVENT_SALE_CREATED = 'sale.created';
    public const EVENT_SALE_RETURNED = 'sale.returned';
    public const EVENT_SESSION_UPDATED = 'session.updated';
    public const EVENT_FINANCE_UPDATED = 'finance.updated';
    public const EVENT_SETTINGS_UPDATED = 'settings.updated';
    public const EVENT_DATA_UPDATED = 'data.updated';

    /**
     * Dispatch single StoreDataUpdated event secara aman:
     * - Menunggu DB::afterCommit() bila sedang berada di dalam transaksi DB
     * - Fail-safe (try/catch) agar transaksi POS tidak pernah gagal jika Reverb offline
     */
    public static function dispatch(
        ?int $storeId,
        string $eventName,
        string $resource = 'all',
        string $action = 'updated',
        mixed $entityId = null
    ): void {
        $resolvedStoreId = $storeId ?: (Auth::check() ? (int) (Auth::user()->store_id ?? 0) : 0);

        if ($resolvedStoreId <= 0) {
            return;
        }

        $callback = static function () use ($resolvedStoreId, $eventName, $resource, $action, $entityId): void {
            try {
                event(new StoreDataUpdated(
                    storeId: $resolvedStoreId,
                    eventName: $eventName,
                    resource: $resource,
                    action: $action,
                    entityId: $entityId,
                ));
            } catch (Throwable $e) {
                Log::warning('StoreDataUpdated broadcast skipped due to transport error.', [
                    'store_id' => $resolvedStoreId,
                    'event' => $eventName,
                    'resource' => $resource,
                    'action' => $action,
                    'entity_id' => $entityId,
                    'error' => $e->getMessage(),
                ]);
            }
        };

        if (DB::transactionLevel() > 0) {
            DB::afterCommit($callback);
            return;
        }

        $callback();
    }

    /**
     * Dispatch beberapa event sekaligus (misal: sale.created + stock.updated + finance.updated).
     *
     * @param  array<int, array{0: string, 1?: string, 2?: string, 3?: mixed}>  $events
     */
    public static function dispatchMany(?int $storeId, array $events): void
    {
        foreach ($events as $item) {
            self::dispatch(
                $storeId,
                $item[0],
                $item[1] ?? 'all',
                $item[2] ?? 'updated',
                $item[3] ?? null,
            );
        }
    }
}
