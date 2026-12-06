import { useEffect, useRef } from 'react';
import {
  REALTIME_SYNC_EVENT,
  isRealtimeConnected,
  onRealtimeStatusChange,
} from '../lib/realtime';

/**
 * Hybrid WebSocket-First + Smart Fallback Auto-Refresh Hook.
 *
 * Kompatibel dengan semua signature:
 * - useAutoRefresh(fetchFn, 15000)
 * - useAutoRefresh(fetchFn, 15000, true)
 * - useAutoRefresh(fetchFn, 15000, { enabled: true, resource: 'products' })
 * - useAutoRefresh(fetchFn, 15000, { enabled: true, resource: ['products', 'sales'] })
 */
const useAutoRefresh = (fetchFn, intervalMs = 15000, enabledOrOptions = true) => {
  const options =
    typeof enabledOrOptions === 'object' && enabledOrOptions !== null
      ? enabledOrOptions
      : { enabled: Boolean(enabledOrOptions), resource: 'all' };

  const enabled = options.enabled !== undefined ? Boolean(options.enabled) : true;
  const resource = options.resource || 'all';
  const resourceKey = Array.isArray(resource) ? resource.join('|') : String(resource);

  const savedFetchFn = useRef(fetchFn);
  const inFlightRef = useRef(false);
  const lastDurationRef = useRef(0);

  useEffect(() => {
    savedFetchFn.current = fetchFn;
  }, [fetchFn]);

  useEffect(() => {
    if (!enabled) return;

    let timerId = null;
    let isDisposed = false;
    const resourceList = resourceKey.split('|');

    const matchesResource = (incomingResource) => {
      if (!incomingResource || incomingResource === 'all' || resourceList.includes('all')) {
        return true;
      }
      return resourceList.includes(incomingResource);
    };

    const runSilentFetch = async () => {
      if (isDisposed || inFlightRef.current) return;
      if (document.hidden || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        return;
      }

      inFlightRef.current = true;
      const startedAt = performance.now();
      try {
        await Promise.resolve(savedFetchFn.current(true));
      } catch {
        // Silent background refresh should never throw unhandled rejections
      } finally {
        lastDurationRef.current = performance.now() - startedAt;
        inFlightRef.current = false;
      }
    };

    const clearTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const scheduleNextFallback = () => {
      clearTimer();
      if (isDisposed || isRealtimeConnected()) return;

      const adaptiveDelay = Math.max(
        intervalMs,
        Math.min(Math.round(lastDurationRef.current * 2.5), 60_000)
      );

      timerId = setTimeout(async () => {
        if (isDisposed || isRealtimeConnected()) return;
        await runSilentFetch();
        scheduleNextFallback();
      }, adaptiveDelay);
    };

    // 1. Listen to Reverb WebSocket sync events
    const handleRealtimeEvent = (event) => {
      const incomingResource = event?.detail?.resource || 'all';
      if (matchesResource(incomingResource)) {
        runSilentFetch();
      }
    };
    window.addEventListener(REALTIME_SYNC_EVENT, handleRealtimeEvent);

    // 2. React to Reverb connection state transitions (stop timer when WS connected!)
    const unsubscribeStatus = onRealtimeStatusChange((wsConnected) => {
      if (wsConnected) {
        clearTimer();
      } else {
        scheduleNextFallback();
      }
    });

    // 3. Visibility & online listeners for smart fallback recovery
    const handleVisibilityChange = () => {
      if (!document.hidden && !isRealtimeConnected()) {
        runSilentFetch().then(() => scheduleNextFallback());
      } else if (document.hidden) {
        clearTimer();
      }
    };

    const handleOnline = () => {
      if (!isRealtimeConnected()) {
        runSilentFetch().then(() => scheduleNextFallback());
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    // Start fallback timer ONLY if WebSocket is not currently connected
    if (!isRealtimeConnected()) {
      scheduleNextFallback();
    }

    return () => {
      isDisposed = true;
      clearTimer();
      window.removeEventListener(REALTIME_SYNC_EVENT, handleRealtimeEvent);
      unsubscribeStatus();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [intervalMs, enabled, resourceKey]);
};

export default useAutoRefresh;
