'use client';

import React, { useState } from 'react';
import { ShieldCheck, LockKeyhole, ArrowLeft, Sun, Moon } from 'lucide-react';
import { motion } from 'motion/react';
import { useThemeMode } from '@/lib/client/theme';

interface AuthGateProps {
  mode: 'claim_required' | 'login_required';
  onAuthenticated: (token: string) => void;
}

export default function AuthGate({ mode, onAuthenticated }: AuthGateProps) {
  const { theme, toggleTheme } = useThemeMode();
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isClaim = mode === 'claim_required';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (passcode.trim().length < 6) {
      setError('رمز عبور باید حداقل ۶ کاراکتر باشد.');
      return;
    }

    if (isClaim && passcode !== confirmPasscode) {
      setError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isClaim ? 'claim' : 'login',
          passcode,
        }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error ?? 'ورود ناموفق بود.');
        return;
      }
      onAuthenticated(data.token);
    } catch {
      setError('خطا در برقراری ارتباط با سرور.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 relative">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'تغییر به تم روشن' : 'تغییر به تم تاریک'}
        className="absolute top-5 left-5 h-10 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        {theme === 'dark' ? (
          <>
            <Sun className="w-4 h-4 text-amber-400" />
            <span>تم روشن</span>
          </>
        ) : (
          <>
            <Moon className="w-4 h-4 text-slate-600" />
            <span>تم تاریک</span>
          </>
        )}
      </button>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-700 dark:text-sky-400 shrink-0">
            {isClaim ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <LockKeyhole className="w-5 h-5" />
            )}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isClaim
                ? 'راه‌اندازی اولیه پنل مدیریت'
                : 'ورود به مدیریت شماره‌های تلگرام'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isClaim
                ? 'برای حفاظت از داده‌ها و خروجی‌های D1 یک رمز عبور مدیر تعیین کنید.'
                : 'برای دسترسی به کمپین‌ها و خروجی‌ها رمز عبور مدیر را وارد کنید.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-passcode"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {isClaim ? 'رمز عبور مدیر (حداقل ۶ کاراکتر)' : 'رمز عبور مدیر'}
            </label>
            <input
              id="admin-passcode"
              type="password"
              autoComplete={isClaim ? 'new-password' : 'current-password'}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="رمز عبور را وارد کنید..."
              className="w-full h-11 px-3.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              required
            />
          </div>

          {isClaim && (
            <div>
              <label
                htmlFor="admin-passcode-confirm"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                تکرار رمز عبور مدیر
              </label>
              <input
                id="admin-passcode-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="رمز عبور را دوباره وارد کنید..."
                className="w-full h-11 px-3.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                required
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3.5 py-2.5"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 px-4 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <span>
              {submitting
                ? 'در حال بررسی...'
                : isClaim
                ? 'ثبت رمز عبور و ورود'
                : 'ورود به داشبورد'}
            </span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </form>

        <p className="text-xs text-slate-500 dark:text-slate-400 mt-6 leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-4">
          نشست مدیر به‌صورت امن در حافظه نگهداری می‌شود و رمز عبور با الگوریتم
          سروری رمزنگاری می‌گردد. برای استقرار نهایی می‌توانید مقدار{' '}
          <span className="font-mono text-slate-700 dark:text-slate-300">
            ADMIN_PASSCODE
          </span>{' '}
          را در Cloudflare Secrets تنظیم کنید.
        </p>
      </motion.div>
    </main>
  );
}
