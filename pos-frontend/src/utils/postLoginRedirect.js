import { useEffect, useState } from 'react';

export const POST_LOGIN_REDIRECT_KEY = 'post_login_redirect';

/**
 * Validasi murni (tanpa side-effect) terhadap target redirect pasca login.
 */
export const resolvePostLoginRedirect = (saved, isDeveloper, isSuperadmin, fallback) => {
  if (!saved || typeof saved !== 'string') return fallback;
  if (!saved.startsWith('/') || saved.startsWith('//')) return fallback;
  if (saved === '/login' || saved === '/developer/login' || saved === '/register-store') return fallback;

  const isDevPath =
    saved.startsWith('/superadmin/developer-portal') || saved.startsWith('/superadmin/stores');
  if (isDeveloper) {
    return isDevPath ? saved : fallback;
  }
  if (isSuperadmin) {
    return saved.startsWith('/superadmin/') && !isDevPath ? saved : fallback;
  }
  return saved.startsWith('/cashier') ? saved : fallback;
};

const readPostLoginTarget = (isDeveloper, isSuperadmin, defaultLanding) => {
  try {
    const saved = sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY);
    return resolvePostLoginRedirect(saved, isDeveloper, isSuperadmin, defaultLanding);
  } catch {
    return defaultLanding;
  }
};

/**
 * StrictMode-safe hook untuk membaca target redirect pasca-login sekali per transisi auth
 * (tanpa mutasi sessionStorage di fase render) dan membersihkan sessionStorage pada useEffect.
 */
export const usePostLoginRedirect = ({
  user,
  loading = false,
  isDeveloper,
  isSuperadmin,
  defaultLanding,
}) => {
  const activeUserId = !loading && user ? (user.id ?? '__authenticated__') : null;

  const [captured, setCaptured] = useState(() => ({
    userId: activeUserId,
    target: activeUserId ? readPostLoginTarget(isDeveloper, isSuperadmin, defaultLanding) : defaultLanding,
  }));

  let postLoginTarget = captured.target;
  if (captured.userId !== activeUserId) {
    const nextTarget = activeUserId
      ? readPostLoginTarget(isDeveloper, isSuperadmin, defaultLanding)
      : defaultLanding;
    setCaptured({ userId: activeUserId, target: nextTarget });
    postLoginTarget = nextTarget;
  }

  useEffect(() => {
    if (!activeUserId) return;
    try {
      if (sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY)) {
        sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [activeUserId]);

  return postLoginTarget;
};
