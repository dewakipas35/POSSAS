import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';

export const ACCENT_PRESETS = [
  { id: 'ocean', label: 'Ocean', swatch: '#2563eb', darkSwatch: '#3b82f6' },
  { id: 'emerald', label: 'Emerald', swatch: '#059669', darkSwatch: '#10b981' },
  { id: 'violet', label: 'Violet', swatch: '#7c3aed', darkSwatch: '#8b5cf6' },
  { id: 'zinc', label: 'Zinc', swatch: '#18181b', darkSwatch: '#fafafa' },
];

const VALID_ACCENTS = new Set(ACCENT_PRESETS.map((p) => p.id));

const ThemeContext = createContext();

export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider = ({ children }) => {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [accent, setAccentState] = useState(() => {
    const saved = localStorage.getItem('accent');
    return saved && VALID_ACCENTS.has(saved) ? saved : 'ocean';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accent);
    localStorage.setItem('accent', accent);
  }, [accent]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setAccent = useCallback((nextAccent) => {
    if (VALID_ACCENTS.has(nextAccent)) {
      setAccentState(nextAccent);
    }
  }, []);

  const value = useMemo(
    () => ({ theme, toggleTheme, accent, setAccent, accentPresets: ACCENT_PRESETS }),
    [theme, toggleTheme, accent, setAccent]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
