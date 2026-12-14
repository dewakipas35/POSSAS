import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import api from './api';
import { useAuth } from './AuthContext';
import { REALTIME_SYNC_EVENT } from './lib/realtime';

const SettingsContext = createContext();

const DEFAULT_SETTINGS = {
  app_name: 'POS Kasir Pintar',
  app_logo: '',
  store_name: '',
  store_logo: '',
  store_address: '',
  tax_rate_percent: '11',
  ppn_percentage: '11',
  receipt_footer: '',
};

export const SettingsProvider = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const hasLoadedOnceRef = useRef(false);
  const defaultFaviconHrefRef = useRef(
    typeof document !== 'undefined'
      ? document.querySelector("link[rel~='icon']")?.getAttribute('href') || '/favicon.svg'
      : '/favicon.svg'
  );

  const applyIdentity = useCallback((appName, appLogo, storeName, storeLogo) => {
    const finalAppName = appName?.trim() || 'POS Kasir Pintar';
    const finalLogo = appLogo || storeLogo;

    // 1. Dynamic Tab Title (prevent duplicated title when storeName === appName)
    const trimmedStoreName = storeName?.trim() || '';
    if (trimmedStoreName && trimmedStoreName.toLowerCase() !== finalAppName.toLowerCase()) {
      document.title = `${trimmedStoreName} - ${finalAppName}`;
    } else {
      document.title = finalAppName;
    }

    // 2. Dynamic Favicon (reset to initial default icon when logo is cleared)
    let link = document.querySelector("link[rel~='icon']");
    if (finalLogo) {
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = finalLogo;
    } else if (link) {
      if (defaultFaviconHrefRef.current) {
        link.href = defaultFaviconHrefRef.current;
      } else {
        link.remove();
      }
    }
  }, []);

  const fetchSettings = useCallback(async (silent = false) => {
    if (!silent) setLoadingSettings(true);
    try {
      const res = await api.get('/settings', { skipDedup: true });
      const data = res.data || {};
      const newSettings = {
        app_name: data.app_name || 'POS Kasir Pintar',
        app_logo: data.app_logo || '',
        store_name: data.store_name || '',
        store_logo: data.store_logo || '',
        store_address: data.store_address || '',
        tax_rate_percent: data.tax_rate_percent ?? data.ppn_percentage ?? '11',
        ppn_percentage: data.ppn_percentage ?? data.tax_rate_percent ?? '11',
        receipt_footer: data.receipt_footer || '',
      };
      setSettings(newSettings);
      applyIdentity(newSettings.app_name, newSettings.app_logo, newSettings.store_name, newSettings.store_logo);
    } catch (error) {
      console.error('Failed to load global settings:', error);
    } finally {
      hasLoadedOnceRef.current = true;
      if (!silent) setLoadingSettings(false);
    }
  }, [applyIdentity]);

  // Re-fetch settings whenever user logs in, switches store, or logs out
  const userId = user?.id ?? null;
  const userStoreId = user?.store_id ?? user?.store?.id ?? null;

  useEffect(() => {
    if (authLoading) return;
    if (!userId) {
      setSettings(DEFAULT_SETTINGS);
      applyIdentity(DEFAULT_SETTINGS.app_name, DEFAULT_SETTINGS.app_logo, '', '');
    }
    fetchSettings(hasLoadedOnceRef.current);
  }, [authLoading, userId, userStoreId, fetchSettings, applyIdentity]);

  // Real-time sync when settings change on backend (via Laravel Reverb)
  useEffect(() => {
    const handleRealtimeSync = (event) => {
      const resource = event?.detail?.resource;
      if (resource === 'settings' || resource === 'all') {
        fetchSettings(true);
      }
    };
    window.addEventListener(REALTIME_SYNC_EVENT, handleRealtimeSync);
    return () => {
      window.removeEventListener(REALTIME_SYNC_EVENT, handleRealtimeSync);
    };
  }, [fetchSettings]);

  const updateSettingsState = useCallback((newSettings) => {
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      applyIdentity(updated.app_name, updated.app_logo, updated.store_name, updated.store_logo);
      return updated;
    });
  }, [applyIdentity]);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        loadingSettings,
        fetchSettings,
        updateSettingsState,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};

export default SettingsContext;
