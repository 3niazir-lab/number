'use client';

import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/hooks/use-theme';

interface ThemeToggleProps {
  variant?: 'sidebar' | 'compact';
}

export function ThemeToggle({ variant = 'compact' }: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
        className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2.5">
          {isDark ? (
            <Sun className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <Moon className="w-4 h-4 text-slate-500 shrink-0" />
          )}
          <span>{isDark ? 'حالت روشن (لایت)' : 'حالت تاریک (دارک)'}</span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      {isDark ? (
        <>
          <Sun className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="hidden sm:inline">لایت مد</span>
        </>
      ) : (
        <>
          <Moon className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="hidden sm:inline">دارک مد</span>
        </>
      )}
    </button>
  );
}
