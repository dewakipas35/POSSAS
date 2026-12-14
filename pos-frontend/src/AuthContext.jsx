import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import api, { clearApiCache } from './api';
import { queryClient } from './lib/queryClient';
import { connectRealtime, disconnectRealtime } from './lib/realtime';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

function isDeveloperUser(profile) {
  if (!profile) return false;
  if (profile.role === 'Developer') return true;
  if (Array.isArray(profile.roles)) {
    return profile.roles.some((r) => (typeof r === 'string' ? r : r?.name) === 'Developer');
  }
  return false;
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const resetClientSession = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('token_expires_at');
    disconnectRealtime();
    clearApiCache();
    queryClient.clear();
    setUser(null);
  }, []);

  const fetchUser = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (token) {
        const response = await api.get('/profile', { skipDedup: true });
        const profile = response.data?.data || response.data;
        setUser(profile);
        connectRealtime(profile);
      } else {
        disconnectRealtime();
      }
    } catch {
      resetClientSession();
    } finally {
      setLoading(false);
    }
  }, [resetClientSession]);

  useEffect(() => {
    fetchUser();

    const handleSessionExpired = () => {
      resetClientSession();
      toast.error('Sesi berakhir. Silakan login kembali.');
    };
    const handleStorageSync = (e) => {
      if ((e.key === null && !localStorage.getItem('token')) || (e.key === 'token' && !e.newValue)) {
        resetClientSession();
      } else if (e.key === 'token' && e.newValue && e.newValue !== e.oldValue) {
        disconnectRealtime();
        clearApiCache();
        queryClient.clear();
        fetchUser();
      }
    };
    window.addEventListener('auth:session-expired', handleSessionExpired);
    window.addEventListener('storage', handleStorageSync);

    return () => {
      window.removeEventListener('auth:session-expired', handleSessionExpired);
      window.removeEventListener('storage', handleStorageSync);
      disconnectRealtime();
    };
  }, [fetchUser, resetClientSession]);

  // Tampilkan pesan sesi berakhir SETELAH aplikasi selesai loading (saat <Toaster /> sudah terpasang)
  useEffect(() => {
    if (loading) return;
    try {
      const expiredMsg = sessionStorage.getItem('session_expired_message');
      if (expiredMsg) {
        sessionStorage.removeItem('session_expired_message');
        toast.error(expiredMsg);
      }
    } catch {
      // ignore
    }
  }, [loading]);

  // Peringatan ±5 menit sebelum token kedaluwarsa (mendukung masa berlaku >= 24 jam lewat penjadwalan bertahap)
  useEffect(() => {
    if (!user) return;
    const expiresAtRaw = localStorage.getItem('token_expires_at');
    if (!expiresAtRaw) return;
    const expiresAtMs = Date.parse(expiresAtRaw);
    if (!Number.isFinite(expiresAtMs)) return;

    const warnLeadMs = 5 * 60 * 1000;
    const maxChunkMs = 60 * 60 * 1000;
    let timerId = null;
    let cancelled = false;

    const scheduleCheck = () => {
      if (cancelled) return;
      const nowMs = Date.now();
      const delayMs = expiresAtMs - nowMs - warnLeadMs;
      if (delayMs <= 0) {
        if (expiresAtMs > nowMs) {
          toast('Sesi login Anda akan segera berakhir (kurang dari 5 menit). Silakan simpan pekerjaan Anda.', { icon: '⏰' });
        }
        return;
      }
      if (delayMs > maxChunkMs) {
        timerId = setTimeout(scheduleCheck, maxChunkMs);
      } else {
        timerId = setTimeout(() => {
          if (!cancelled) {
            toast('Sesi login Anda akan berakhir dalam 5 menit. Silakan simpan pekerjaan Anda.', { icon: '⏰' });
          }
        }, delayMs);
      }
    };

    scheduleCheck();
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [user]);

  const login = async (credentials, optionsOrPassword = {}) => {
    try {
      let payload = {};
      let portal = 'public';

      if (typeof credentials === 'object' && credentials !== null) {
        payload = credentials;
        if (typeof optionsOrPassword === 'object' && optionsOrPassword !== null && optionsOrPassword.portal) {
          portal = optionsOrPassword.portal;
        }
      } else {
        payload = { email: credentials, password: optionsOrPassword };
      }

      const response = await api.post('/login', payload);
      const token = response.data?.access_token;

      if (!token) {
        return { success: false, message: response.data?.message || 'Login failed' };
      }

      // Strict Pre-Commit Portal Isolation: verify role BEFORE committing token or user state
      const tempAuthHeader = { Authorization: `Bearer ${token}` };
      let profile = null;
      try {
        const profileRes = await api.get('/profile', {
          headers: tempAuthHeader,
          skipDedup: true,
        });
        profile = profileRes.data?.data || profileRes.data;
      } catch {
        await api.post('/logout', {}, { headers: tempAuthHeader }).catch(() => {});
        resetClientSession();
        return { success: false, message: 'Gagal memverifikasi profil akun.' };
      }

      const isDev = isDeveloperUser(profile);

      if (portal === 'public' && isDev) {
        await api.post('/logout', {}, { headers: tempAuthHeader }).catch(() => {});
        resetClientSession();
        return { success: false, message: 'Akun ini tidak dapat masuk melalui portal ini.' };
      }

      if (portal === 'developer' && !isDev) {
        await api.post('/logout', {}, { headers: tempAuthHeader }).catch(() => {});
        resetClientSession();
        return { success: false, message: 'Akses Ditolak: Akun Anda bukan Platform Developer.' };
      }

      // Role verified — commit session cleanly
      clearApiCache();
      queryClient.clear();
      localStorage.setItem('token', token);
      if (response.data?.expires_at) {
        localStorage.setItem('token_expires_at', response.data.expires_at);
      } else {
        localStorage.removeItem('token_expires_at');
      }
      setUser(profile);
      connectRealtime(profile);

      return { success: true, user: profile };
    } catch (error) {
      const msg = error.response?.data?.message || 'Login failed. Please check your credentials.';
      return { success: false, message: msg };
    }
  };

  const logout = async () => {
    try {
      await api.post('/logout');
    } catch (e) {
      console.error(e);
    }
    resetClientSession();
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
