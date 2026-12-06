<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class StoreDataUpdated implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public int $storeId;

    public string $eventName;

    public string $resource;

    public string $action;

    public mixed $entityId;

    public function __construct(
        int $storeId,
        string $eventName,
        string $resource = 'all',
        string $action = 'updated',
        $entityId = null
    ) {
        $this->storeId = $storeId;
        $this->eventName = $eventName;
        $this->resource = $resource;
        $this->action = $action;
        $this->entityId = $entityId;
    }

    /**
     * Broadcast ke private channel multi-tenant: store.{storeId}
     */
    public function broadcastOn(): PrivateChannel
    {
        return new PrivateChannel("store.{$this->storeId}");
    }

    /**
     * Nama event persis yang didengarkan Laravel Echo frontend (tanpa titik di depan).
     */
    public function broadcastAs(): string
    {
        return $this->eventName;
    }

    /**
     * Payload ringan untuk invalidasi cache TanStack Query di frontend.
     *
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return [
            'store_id' => $this->storeId,
            'resource' => $this->resource,
            'action' => $this->action,
            'id' => $this->entityId,
            'timestamp' => now()->timestamp,
        ];
    }
}
