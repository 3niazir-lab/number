'use client';

import React, { useState } from 'react';
import { Lock, ShieldCheck, ArrowLeft, KeyRound } from 'lucide-react';
import { motion } from 'motion/react';
import { ThemeToggle } from './ThemeToggle';

interface AdminAuthGateProps {
  needsClaim: boolean;
  envPasscodeActive: boolean;
  onAuthenticated: (token: string) => void;
}

export function AdminAuthGate({
  needsClaim,
  envPasscodeActive,
  onAuthenticated,
}: AdminAuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.trim().length < 6) {
      setError('رمز عبور باید حداقل ۶ کاراکتر باشد.');
      return;
    }

    if (needsClaim && password !== confirmPassword) {
      setError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: needsClaim ? 'claim' : 'login',
          password: password.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setError(data.error || 'خطا در ورود به سامانه.');
        return;
      }
      onAuthenticated(data.token);
    } catch {
      setError('ارتباط با سرور برقرار نشد.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center px-4 py-12 relative">
      <div className="absolute top-4 left-4">
        <ThemeToggle variant="compact" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
            {needsClaim ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {needsClaim
                ? 'تنظیم اولیه رمز مدیر سامانه'
                : 'ورود به پنل مدیریت شماره‌های تلگرام'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              استقرار کلودفلر · دیتابیس D1 · مبتنی بر رضایت کاربر
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
          {needsClaim
            ? 'برای محافظت از داده‌های مشتریان، خروجی اکسل و وب‌هوک تلگرام، یک رمز عبور مدیر برای اولین بار تعیین کنید. این رمز به صورت امن در سرور ذخیره می‌شود.'
            : envPasscodeActive
              ? 'گذرواژه مدیریت در متغیر محیطی سرور فعال است. برای دسترسی به داشبورد، رمز عبور را وارد کنید.'
              : 'برای دسترسی به کمپین‌ها، مولد بازه شماره و خروجی گزارش‌ها وارد شوید.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              {needsClaim ? 'رمز عبور جدید مدیر' : 'رمز عبور مدیر'}
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete={needsClaim ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="حداقل ۶ کاراکتر"
              dir="ltr"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 text-right placeholder:text-right placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              required
            />
          </div>

          {needsClaim && (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
              >
                تکرار رمز عبور
              </label>
              <input
                id="admin-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="تکرار رمز عبور"
                dir="ltr"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 text-right placeholder:text-right placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                required
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-700 dark:bg-blue-600 hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium py-2.5 px-4 transition-colors cursor-pointer"
          >
            <span>
              {submitting
                ? 'در حال بررسی...'
                : needsClaim
                  ? 'ثبت رمز عبور و ورود به داشبورد'
                  : 'ورود به پنل مدیریت'}
            </span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <span>نشست مدیریت با توکن امضاشده در حافظه امن مرورگر نگهداری می‌شود.</span>
        </div>
      </motion.div>
    </div>
  );
}
