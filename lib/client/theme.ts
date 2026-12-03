'use client';

import { useEffect, useSyncExternalStore } from 'react';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'tg_optin_theme';
const listeners = new Set<() => void>();

function readTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  } catch {
    return 'light';
  }
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function setThemeMode(next: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
  document.documentElement.classList.toggle('dark', next === 'dark');
  for (const listener of listeners) {
    listener();
  }
}

export function useThemeMode(): {
  theme: ThemeMode;
  toggleTheme: () => void;
} {
  const theme = useSyncExternalStore<ThemeMode>(
    subscribe,
    readTheme,
    () => 'light'
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  return {
    theme,
    toggleTheme: () => setThemeMode(theme === 'dark' ? 'light' : 'dark'),
  };
}
