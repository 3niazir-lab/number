'use client';

import { useCallback, useSyncExternalStore } from 'react';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'optin_theme';
const THEME_CHANGE_EVENT = 'optin-theme-change';

function getSnapshot(): ThemeMode {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function getServerSnapshot(): ThemeMode {
  return 'light';
}

function subscribe(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      const nextDark = e.newValue === 'dark';
      document.documentElement.classList.toggle('dark', nextDark);
      callback();
    }
  };
  const onThemeEvent = () => callback();

  window.addEventListener('storage', onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
  };
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setTheme = useCallback((next: ThemeMode) => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }, []);

  const toggleTheme = useCallback(() => {
    const current = getSnapshot();
    setTheme(current === 'dark' ? 'light' : 'dark');
  }, [setTheme]);

  return { theme, isDark: theme === 'dark', setTheme, toggleTheme };
}
