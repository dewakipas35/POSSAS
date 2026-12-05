import React, { createContext, useContext, useState, useEffect } from 'react';
import api from './api';

const SettingsContext = createContext();

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState({
    app_name: 'POS Kasir Pintar',
    app_logo: '',
    store_name: '',
    store_logo: '',
    store_address: '',
    tax_rate_percent: '11',
    ppn_percentage: '11',
    receipt_footer: '',
  });
  const [loadingSettings, setLoadingSettings] = useState(true);

  const applyIdentity = (appName, appLogo, storeName, storeLogo) => {
    const finalAppName = appName?.trim() || 'POS Kasir Pintar';
    const finalLogo = appLogo || storeLogo;

    // 1. Dynamic Tab Title
    if (storeName && storeName.trim()) {
      document.title = `${storeName.trim()} - ${finalAppName}`;
    } else {
      document.title = finalAppName;
    }

    // 2. Dynamic Favicon
    if (finalLogo) {
      let link = document.querySelector("link[rel~='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = finalLogo;
    }
  };

  const fetchSettings = async (silent = false) => {
    if (!silent) setLoadingSettings(true);
    try {
      const res = await api.get('/settings');
      const data = res.data || {};
      const newSettings = {
        app_name: data.app_name || 'POS Kasir Pintar',
        app_logo: data.app_logo || '',
        store_name: data.store_name || '',
        store_logo: data.store_logo || '',
        store_address: data.store_address || '',
        tax_rate_percent: data.tax_rate_percent || data.ppn_percentage || '11',
        ppn_percentage: data.ppn_percentage || data.tax_rate_percent || '11',
        receipt_footer: data.receipt_footer || '',
      };
      setSettings(newSettings);
      applyIdentity(newSettings.app_name, newSettings.app_logo, newSettings.store_name, newSettings.store_logo);
    } catch (error) {
      console.error('Failed to load global settings:', error);
    } finally {
      if (!silent) setLoadingSettings(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const updateSettingsState = (newSettings) => {
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      applyIdentity(updated.app_name, updated.app_logo, updated.store_name, updated.store_logo);
      return updated;
    });
  };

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
