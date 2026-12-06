import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import { invalidatePosResource } from './queryClient';

export const REALTIME_SYNC_EVENT = 'pos:realtime-sync';

let echoInstance = null;
let connected = false;
let activeStoreId = null;
let activeToken = null;
const statusListeners = new Set();

function setConnected(nextState) {
  if (connected === nextState) return;
  connected = nextState;
  statusListeners.forEach((cb) => {
    try {
      cb(connected);
    } catch {
      // ignore listener errors
    }
  });
}

export function isRealtimeConnected() {
  return connected;
}

export function onRealtimeStatusChange(cb) {
  if (typeof cb !== 'function') return () => {};
  statusListeners.add(cb);
  return () => {
    statusListeners.delete(cb);
  };
}

export function emitRealtimeSync(resource = 'all', payload = null) {
  invalidatePosResource(resource);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(REALTIME_SYNC_EVENT, {
        detail: {
          resource,
          payload,
          timestamp: Date.now(),
        },
      })
    );
  }
}

export function disconnectRealtime() {
  if (echoInstance) {
    try {
      if (activeStoreId) {
        echoInstance.leave(`store.${activeStoreId}`);
      }
      echoInstance.disconnect();
    } catch {
      // ignore cleanup errors
    }
    echoInstance = null;
  }
  activeStoreId = null;
  activeToken = null;
  setConnected(false);
}

export function connectRealtime(user) {
  const appKey = import.meta.env.VITE_REVERB_APP_KEY;
  const token = localStorage.getItem('token');
  const storeId = user?.store_id || user?.store?.id || null;

  if (!appKey || !token || !storeId) {
    disconnectRealtime();
    return null;
  }

  // Reuse existing active connection if store & token unchanged
  if (echoInstance && activeStoreId === storeId && activeToken === token) {
    return echoInstance;
  }

  // Tear down stale connection before opening a new one
  disconnectRealtime();

  try {
    window.Pusher = Pusher;

    const scheme =
      import.meta.env.VITE_REVERB_SCHEME ||
      (window.location.protocol === 'https:' ? 'https' : 'http');
    const forceTLS = scheme === 'https';
    const wsPort = Number(import.meta.env.VITE_REVERB_PORT || (forceTLS ? 443 : 8080));
    const wsHost = import.meta.env.VITE_REVERB_HOST || window.location.hostname;

    const rawBackendUrl = import.meta.env.VITE_POS_BACKEND_URL || '';
    const authBase = rawBackendUrl ? rawBackendUrl.replace(/\/api\/v1\/?$/, '') : '';
    const authEndpoint = `${authBase}/broadcasting/auth`;

    echoInstance = new Echo({
      broadcaster: 'reverb',
      key: appKey,
      wsHost,
      wsPort,
      wssPort: wsPort,
      forceTLS,
      enabledTransports: ['ws', 'wss'],
      authEndpoint,
      auth: {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      },
    });

    activeStoreId = storeId;
    activeToken = token;

    const connection = echoInstance.connector?.pusher?.connection;
    if (connection) {
      connection.bind('connected', () => {
        setConnected(true);
        emitRealtimeSync('all');
      });
      connection.bind('disconnected', () => setConnected(false));
      connection.bind('unavailable', () => setConnected(false));
      connection.bind('error', () => setConnected(false));
    }

    const channel = echoInstance.private(`store.${storeId}`);

    channel
      .listen('.product.updated', (e) => emitRealtimeSync('products', e))
      .listen('.stock.updated', (e) => emitRealtimeSync('products', e))
      .listen('.category.updated', (e) => emitRealtimeSync('categories', e))
      .listen('.payment-method.updated', (e) => emitRealtimeSync('payment-methods', e))
      .listen('.sale.created', (e) => emitRealtimeSync('sales', e))
      .listen('.sale.returned', (e) => emitRealtimeSync('sales', e))
      .listen('.session.updated', (e) => emitRealtimeSync('sessions', e))
      .listen('.finance.updated', (e) => emitRealtimeSync('finance', e))
      .listen('.settings.updated', (e) => emitRealtimeSync('settings', e))
      .listen('.data.updated', (e) => emitRealtimeSync(e?.resource || 'all', e));

    return echoInstance;
  } catch {
    disconnectRealtime();
    return null;
  }
}
