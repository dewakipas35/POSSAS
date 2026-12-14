import axios from 'axios';

const MAX_ETAG_ENTRIES = 200;
const etagCache = new Map();
const inFlightGets = new Map();
let mutationEpoch = 0;

function invalidateReadCaches() {
  mutationEpoch += 1;
  etagCache.clear();
  inFlightGets.clear();
}

function serializeParams(params) {
  if (!params || typeof params !== 'object') return '';
  const keys = Object.keys(params).sort();
  return keys
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${k}=${String(params[k])}`)
    .join('&');
}

function buildCacheKey(config) {
  const tokenSuffix = String(config.headers?.Authorization || localStorage.getItem('token') || '').slice(-12);
  const base = config.baseURL || api.defaults.baseURL || '';
  const url = config.url || '';
  const paramsStr = serializeParams(config.params);
  return `${tokenSuffix}|${base}|${url}?${paramsStr}`;
}

function setEtagEntry(key, entry) {
  if (etagCache.has(key)) {
    etagCache.delete(key);
  } else if (etagCache.size >= MAX_ETAG_ENTRIES) {
    const oldestKey = etagCache.keys().next().value;
    if (oldestKey !== undefined) {
      etagCache.delete(oldestKey);
    }
  }
  etagCache.set(key, entry);
}

export function clearApiCache() {
  invalidateReadCaches();
}

const api = axios.create({
  baseURL: import.meta.env.VITE_POS_BACKEND_URL || '/api/v1',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  validateStatus: (status) => (status >= 200 && status < 300) || status === 304,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token && !config.headers?.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const method = (config.method || 'get').toLowerCase();

  if (method === 'get') {
    const cacheKey = buildCacheKey(config);
    config._etagCacheKey = cacheKey;
    config._mutationEpoch = mutationEpoch;
    const cached = etagCache.get(cacheKey);
    if (cached?.etag && !config.headers['If-None-Match']) {
      config.headers['If-None-Match'] = cached.etag;
      // Snapshot cached data onto request config so concurrent etagCache.clear()
      // cannot leave a 304 Not Modified response with an empty string body.
      config._etagCachedData = cached.data;
    }
  } else if (['post', 'put', 'patch', 'delete'].includes(method)) {
    invalidateReadCaches();
  }

  return config;
});

let isRedirectingOn401 = false;

function parseRetryAfterSeconds(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const asInt = Number.parseInt(String(raw).trim(), 10);
  if (Number.isFinite(asInt) && String(asInt) === String(raw).trim() && asInt > 0) {
    return asInt;
  }
  const parsedDate = Date.parse(String(raw));
  if (Number.isFinite(parsedDate)) {
    const delta = Math.ceil((parsedDate - Date.now()) / 1000);
    return delta > 0 ? delta : null;
  }
  return null;
}

api.interceptors.response.use(
  (response) => {
    const method = (response.config?.method || 'get').toLowerCase();
    const cacheKey = response.config?._etagCacheKey;

    if (['post', 'put', 'patch', 'delete'].includes(method)) {
      invalidateReadCaches();
    } else if (method === 'get' && cacheKey) {
      if (response.status === 304) {
        const cached = etagCache.get(cacheKey);
        if (cached && cached.data !== undefined) {
          response.data = cached.data;
        } else if (response.config?._etagCachedData !== undefined) {
          response.data = response.config._etagCachedData;
        }
      } else if (response.status === 200) {
        const etag = response.headers?.etag || response.headers?.ETag;
        if (etag && response.config?._mutationEpoch === mutationEpoch) {
          setEtagEntry(cacheKey, { etag, data: response.data });
        }
      }
    }

    return response;
  },
  (error) => {
    const errMethod = (error.config?.method || '').toLowerCase();
    if (['post', 'put', 'patch', 'delete'].includes(errMethod)) {
      invalidateReadCaches();
    }

    if (error.response) {
      if (error.response.status === 401) {
        const reqUrl = String(error.config?.url || '');
        const isPublicAuthRequest =
          reqUrl.includes('/login') ||
          reqUrl.includes('/auth/') ||
          reqUrl.includes('/register-store');

        const isAlreadyOnLogin =
          window.location.pathname === '/login' ||
          window.location.pathname === '/developer/login' ||
          window.location.pathname === '/register-store';

        if (!isPublicAuthRequest && !isAlreadyOnLogin && !isRedirectingOn401) {
          isRedirectingOn401 = true;
          setTimeout(() => {
            isRedirectingOn401 = false;
          }, 10000);

          localStorage.removeItem('token');
          localStorage.removeItem('token_expires_at');
          clearApiCache();

          const currentPath = `${window.location.pathname}${window.location.search}`;
          try {
            sessionStorage.setItem('post_login_redirect', currentPath);
            sessionStorage.setItem('session_expired_message', 'Sesi berakhir. Silakan login kembali.');
          } catch {
            // ignore storage quota errors
          }
          window.dispatchEvent(new CustomEvent('auth:session-expired'));
          const loginTarget =
            window.location.pathname.startsWith('/superadmin/developer') ||
            window.location.pathname.startsWith('/superadmin/stores') ||
            window.location.pathname.startsWith('/developer')
              ? '/developer/login'
              : '/login';
          window.location.assign(loginTarget);
        }
      } else if (error.response.status === 422) {
        const data = error.response.data;
        if (data?.errors && typeof data.errors === 'object') {
          const messages = Object.values(data.errors).flat().filter(Boolean);
          if (messages.length > 0) {
            error.response.data.message = String(messages[0]);
          }
        }
      } else if (error.response.status === 429) {
        const retryAfterRaw =
          error.response.headers?.['retry-after'] ?? error.response.headers?.['Retry-After'];
        const retryAfterSeconds = parseRetryAfterSeconds(retryAfterRaw);
        let waitText = 'beberapa saat';
        if (retryAfterSeconds && retryAfterSeconds > 0) {
          waitText =
            retryAfterSeconds >= 60
              ? `${Math.ceil(retryAfterSeconds / 60)} menit (${retryAfterSeconds} detik)`
              : `${retryAfterSeconds} detik`;
        }
        const existingMessage =
          typeof error.response.data?.message === 'string'
            ? error.response.data.message.trim()
            : '';
        const isGenericThrottle =
          !existingMessage || existingMessage.toLowerCase() === 'too many attempts.';

        error.response.data = {
          ...(typeof error.response.data === 'object' && error.response.data !== null
            ? error.response.data
            : {}),
          message: isGenericThrottle
            ? `Terlalu banyak percobaan. Silakan tunggu ${waitText} lalu coba lagi.`
            : existingMessage,
        };
      } else if (error.response.status >= 500) {
        const rawData =
          typeof error.response.data === 'object' && error.response.data !== null
            ? error.response.data
            : {};
        const existingMessage =
          typeof rawData.message === 'string' ? rawData.message.trim() : '';
        const looksInternal =
          !existingMessage ||
          Boolean(rawData.exception) ||
          Boolean(rawData.trace) ||
          /SQLSTATE|PDOException|Stack trace|vendor[\\/]/i.test(existingMessage);

        error.response.data = {
          ...rawData,
          message: looksInternal
            ? 'Terjadi kesalahan internal pada server. Silakan coba lagi.'
            : existingMessage,
        };
      }
    } else if (error.request) {
      error.message = 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
    }
    return Promise.reject(error);
  }
);

// Concurrent In-Flight GET Deduplication
const originalGet = api.get.bind(api);
api.get = (url, config = {}) => {
  if (config?.skipDedup) {
    return originalGet(url, config);
  }

  const dedupKey = buildCacheKey({ ...config, url });
  if (inFlightGets.has(dedupKey)) {
    return inFlightGets.get(dedupKey);
  }

  const promise = originalGet(url, config).finally(() => {
    if (inFlightGets.get(dedupKey) === promise) {
      inFlightGets.delete(dedupKey);
    }
  });

  inFlightGets.set(dedupKey, promise);
  return promise;
};

export default api;
