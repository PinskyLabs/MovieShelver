import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { CONFIG } from '../config';
import type { ThemeMode } from '../types';

function readStoredTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(CONFIG.THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // Ignore storage errors
  }
  return 'system';
}

function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyThemeToDOM(isDark: boolean): void {
  document.documentElement.classList.toggle('dark', isDark);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isDark ? CONFIG.BACKGROUND_DARK : CONFIG.BACKGROUND_LIGHT);
  }

  if (Capacitor.isNativePlatform()) {
    void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
    void StatusBar.setBackgroundColor({
      color: isDark ? CONFIG.BACKGROUND_DARK : CONFIG.BACKGROUND_LIGHT,
    }).catch(() => {});
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(readStoredTheme);
  const [isDark, setIsDark] = useState<boolean>(() => resolveIsDark(readStoredTheme()));

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    try {
      localStorage.setItem(CONFIG.THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const apply = () => {
      const resolved = resolveIsDark(theme);
      setIsDark(resolved);
      applyThemeToDOM(resolved);
    };

    apply();

    if (theme !== 'system') return;

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => apply();
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [theme]);

  return { theme, setTheme, isDark };
}
