import axios from 'axios';

const MAX_ETAG_ENTRIES = 200;
const etagCache = new Map();
const inFlightGets = new Map();

function serializeParams(params) {
  if (!params || typeof params !== 'object') return '';
  const keys = Object.keys(params).sort();
  return keys
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${k}=${String(params[k])}`)
    .join('&');
}

function buildCacheKey(config) {
  const token = localStorage.getItem('token') || '';
  const tokenSuffix = token.slice(-12);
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
  etagCache.clear();
  inFlightGets.clear();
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
    const cached = etagCache.get(cacheKey);
    if (cached?.etag && !config.headers['If-None-Match']) {
      config.headers['If-None-Match'] = cached.etag;
    }
  } else if (['post', 'put', 'patch', 'delete'].includes(method)) {
    etagCache.clear();
  }

  return config;
});

api.interceptors.response.use(
  (response) => {
    const method = (response.config?.method || 'get').toLowerCase();
    const cacheKey = response.config?._etagCacheKey;

    if (method === 'get' && cacheKey) {
      if (response.status === 304) {
        const cached = etagCache.get(cacheKey);
        if (cached) {
          response.data = cached.data;
        }
      } else if (response.status === 200) {
        const etag = response.headers?.etag || response.headers?.ETag;
        if (etag) {
          setEtagEntry(cacheKey, { etag, data: response.data });
        }
      }
    }

    return response;
  },
  (error) => {
    if (error.response) {
      if (error.response.status === 401) {
        const reqUrl = String(error.config?.url || '');
        const isPublicAuthRequest =
          reqUrl.includes('/login') ||
          reqUrl.includes('/auth/') ||
          reqUrl.includes('/register-store');

        if (!isPublicAuthRequest && localStorage.getItem('token')) {
          localStorage.removeItem('token');
          localStorage.removeItem('token_expires_at');
          clearApiCache();

          const currentPath = `${window.location.pathname}${window.location.search}`;
          const isAlreadyOnLogin =
            window.location.pathname === '/login' ||
            window.location.pathname === '/developer/login';

          if (!isAlreadyOnLogin) {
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
        }
      } else if (error.response.status === 422) {
        const data = error.response.data;
        if (data?.errors) {
          const firstErrorKey = Object.keys(data.errors)[0];
          const firstErrorMessage = data.errors[firstErrorKey][0];
          error.response.data.message = firstErrorMessage;
        }
      } else if (error.response.status === 429) {
        const retryAfterRaw =
          error.response.headers?.['retry-after'] ?? error.response.headers?.['Retry-After'];
        const retryAfterSeconds = Number.parseInt(String(retryAfterRaw ?? ''), 10);
        let waitText = 'beberapa saat';
        if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
          waitText =
            retryAfterSeconds >= 60
              ? `${Math.ceil(retryAfterSeconds / 60)} menit (${retryAfterSeconds} detik)`
              : `${retryAfterSeconds} detik`;
        }
        error.response.data = {
          ...(error.response.data || {}),
          message: `Terlalu banyak percobaan. Silakan tunggu ${waitText} lalu coba lagi.`,
        };
      } else if (error.response.status >= 500) {
        error.response.data = {
          ...(error.response.data || {}),
          message: 'Terjadi kesalahan internal pada server. Silakan coba lagi.',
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
    inFlightGets.delete(dedupKey);
  });

  inFlightGets.set(dedupKey, promise);
  return promise;
};

export default api;
