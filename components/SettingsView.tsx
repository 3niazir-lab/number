'use client';

import React, { useState } from 'react';
import {
  Save,
  Trash2,
  ShieldCheck,
  Terminal,
  Copy,
  Check,
  Send,
} from 'lucide-react';
import type { SystemSettings } from '@/lib/domain/types';
import { apiFetch, formatPersianNumber } from '@/lib/client/api';

interface SettingsViewProps {
  token: string;
  settings: SystemSettings;
  onRefresh: () => Promise<void>;
}

export default function SettingsView({
  token,
  settings,
  onRefresh,
}: SettingsViewProps) {
  const [botUsername, setBotUsername] = useState(settings.bot_username);
  const [adminChatId, setAdminChatId] = useState(settings.admin_chat_id);
  const [retentionDays, setRetentionDays] = useState(String(settings.retention_days));
  const [notifyOnComplete, setNotifyOnComplete] = useState(settings.notify_on_complete);
  const [saving, setSaving] = useState(false);
  const [purging, setPurging] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [copiedHook, setCopiedHook] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      await apiFetch('/api/settings', token, {
        method: 'PATCH',
        body: JSON.stringify({
          bot_username: botUsername,
          admin_chat_id: adminChatId,
          retention_days: Number(retentionDays) || 90,
          notify_on_complete: notifyOnComplete,
        }),
      });
      await onRefresh();
      setFeedback({ type: 'success', text: 'تنظیمات با موفقیت ذخیره شد.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ذخیره تنظیمات ناموفق بود.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestTelegram() {
    setFeedback(null);
    setTestingTelegram(true);
    try {
      await apiFetch('/api/settings', token, {
        method: 'POST',
        body: JSON.stringify({ action: 'test_telegram' }),
      });
      setFeedback({
        type: 'success',
        text: 'پیام آزمایشی با موفقیت به چت ادمین تلگرام ارسال شد.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'ارسال پیام آزمایشی به تلگرام ناموفق بود.',
      });
    } finally {
      setTestingTelegram(false);
    }
  }

  async function handlePurge() {
    setFeedback(null);
    setPurging(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        deletedNumbers: number;
        deletedExports: number;
      }>('/api/settings', token, {
        method: 'POST',
        body: JSON.stringify({ action: 'purge_expired' }),
      });
      await onRefresh();
      setFeedback({
        type: 'success',
        text: `پاک‌سازی انجام شد: ${formatPersianNumber(res.deletedNumbers)} شماره منقضی و ${formatPersianNumber(res.deletedExports)} فایل خروجی حذف شدند.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'پاک‌سازی انجام نشد.',
      });
    } finally {
      setPurging(false);
    }
  }

  const webhookPathExample = `/api/webhook/telegram/${settings.webhook_secret_path}`;

  async function copyWebhookPath() {
    try {
      await navigator.clipboard.writeText(webhookPathExample);
      setCopiedHook(true);
      setTimeout(() => setCopiedHook(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-sm border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Bot & Retention Settings */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
          تنظیمات ربات تلگرام، اعلان ادمین و نگهداری داده‌ها
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
          توکن ربات (<span className="font-mono">TELEGRAM_BOT_TOKEN</span>) و کلید وب‌هوک فقط در متغیرهای محرمانه سرور و Cloudflare Secrets نگهداری می‌شوند.
        </p>

        <form onSubmit={handleSave} className="space-y-5 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="bot-username"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                نام کاربری ربات (Bot Username)
              </label>
              <input
                id="bot-username"
                type="text"
                dir="ltr"
                value={botUsername}
                onChange={(e) => setBotUsername(e.target.value)}
                placeholder="OptInVerifyBot"
                className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="admin-chat-id"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                شناسه چت ادمین (Admin Chat ID)
              </label>
              <input
                id="admin-chat-id"
                type="text"
                dir="ltr"
                value={adminChatId}
                onChange={(e) => setAdminChatId(e.target.value)}
                placeholder="123456789"
                className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label
                htmlFor="retention-days"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                دوره نگهداری داده‌ها (روز)
              </label>
              <input
                id="retention-days"
                type="number"
                min={1}
                max={3650}
                dir="ltr"
                value={retentionDays}
                onChange={(e) => setRetentionDays(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="pt-5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyOnComplete}
                  onChange={(e) => setNotifyOnComplete(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-500"
                />
                <span>ارسال یک پیام به ادمین هنگام تکمیل کمپین</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}</span>
            </button>

            <button
              type="button"
              disabled={testingTelegram}
              onClick={handleTestTelegram}
              className="h-10 px-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Send className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>{testingTelegram ? 'در حال ارسال تست...' : 'تست ارسال پیام به ادمین'}</span>
            </button>

            <button
              type="button"
              disabled={purging}
              onClick={handlePurge}
              className="h-10 px-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
              <span>{purging ? 'در حال پاک‌سازی...' : 'پاک‌سازی رکوردهای منقضی'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Server Secrets & Webhook Status */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            وضعیت امنیتی وب‌هوک و متغیرهای سرور
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-between">
            <span className="text-slate-700 dark:text-slate-300 font-mono">TELEGRAM_BOT_TOKEN</span>
            <span
              className={
                settings.has_bot_token
                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                  : 'text-amber-700 dark:text-amber-400 font-medium'
              }
            >
              {settings.has_bot_token ? 'پیکربندی شده در سرور' : 'تنظیم نشده در محیط'}
            </span>
          </div>
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-between">
            <span className="text-slate-700 dark:text-slate-300 font-mono">TELEGRAM_WEBHOOK_SECRET</span>
            <span
              className={
                settings.has_webhook_secret
                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                  : 'text-amber-700 dark:text-amber-400 font-medium'
              }
            >
              {settings.has_webhook_secret ? 'پیکربندی شده در سرور' : 'تنظیم نشده در محیط'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            مسیر مخفی وب‌هوک ربات:{' '}
            <code dir="ltr" className="font-mono bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded text-slate-800 dark:text-slate-200">
              {webhookPathExample}
            </code>
          </div>
          <button
            type="button"
            onClick={copyWebhookPath}
            className="h-8 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {copiedHook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedHook ? 'کپی شد' : 'کپی مسیر وب‌هوک'}</span>
          </button>
        </div>
      </section>

      {/* Cloudflare Deployment Reference */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Terminal className="w-5 h-5 text-slate-700 dark:text-slate-300" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            دستورالعمل استقرار روی Cloudflare Workers + D1 + Queues + R2
          </h2>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          پیکربندی کلودفلر در <span className="font-mono">wrangler.jsonc</span> با اتصال دیتابیس <span className="font-mono">DB</span> (Cloudflare D1) و اسکریپت جداول در <span className="font-mono">cloudflare/migrations/0001_initial.sql</span> آماده شده است. تنها نیاز به دیتابیس Cloudflare D1 است.
        </p>

        <pre
          dir="ltr"
          className="text-xs font-mono bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 p-4 rounded-lg overflow-x-auto leading-relaxed"
        >
{`npx wrangler d1 create telegram_optin_db
npx wrangler d1 migrations apply telegram_optin_db --remote
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put ADMIN_PASSCODE
npm run build && npx wrangler deploy`}
        </pre>
      </section>
    </div>
  );
}
