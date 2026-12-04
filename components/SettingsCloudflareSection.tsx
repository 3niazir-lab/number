'use client';

import React, { useMemo, useState } from 'react';
import {
  Bot,
  Cloud,
  Database,
  Trash2,
  CheckCircle2,
  Send,
  Shield,
  Copy,
  Check,
} from 'lucide-react';
import {
  apiFetch,
  formatPersianNumber,
  type AppSettingsItem,
  type CampaignItem,
} from '@/lib/client-api';
import { StageProgressBar, type ProgressStageItem } from './StageProgressBar';

interface SettingsCloudflareSectionProps {
  token: string;
  settings: AppSettingsItem;
  campaigns: CampaignItem[];
  onRefresh: () => Promise<void>;
}

export function SettingsCloudflareSection({
  token,
  settings,
  campaigns,
  onRefresh,
}: SettingsCloudflareSectionProps) {
  const [botUsername, setBotUsername] = useState(settings.botUsername);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [botToken, setBotToken] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [adminChatId, setAdminChatId] = useState(settings.adminChatId);
  const [retentionDays, setRetentionDays] = useState(settings.retentionDays);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedWrangler, setCopiedWrangler] = useState(false);

  // Webhook Consent Simulator state
  const [testPhone, setTestPhone] = useState('09123456789');
  const [testSenderId, setTestSenderId] = useState('77112233');
  const [testContactId, setTestContactId] = useState('77112233');
  const [testCampaignCode, setTestCampaignCode] = useState(campaigns[0]?.code || '');
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [webhookProgress, setWebhookProgress] = useState<{
    visible: boolean;
    percent: number;
    statusText: string;
    state: 'idle' | 'running' | 'completed' | 'error';
    stepIndex: number;
  }>({
    visible: false,
    percent: 0,
    statusText: '',
    state: 'idle',
    stepIndex: 0,
  });

  const webhookStages: ProgressStageItem[] = useMemo(() => {
    const labels = [
      '۱. دریافت پیام وب‌هوک',
      '۲. تطابق مالک شماره',
      '۳. نرمال‌سازی E.164',
      '۴. ثبت رضایت در D1',
    ];
    return labels.map((label, idx) => {
      if (webhookProgress.state === 'error' && idx === webhookProgress.stepIndex) {
        return { id: String(idx), label, status: 'error' };
      }
      if (webhookProgress.state === 'completed' || idx < webhookProgress.stepIndex) {
        return { id: String(idx), label, status: 'done' };
      }
      if (webhookProgress.state === 'running' && idx === webhookProgress.stepIndex) {
        return { id: String(idx), label, status: 'active' };
      }
      return { id: String(idx), label, status: 'pending' };
    });
  }, [webhookProgress]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await apiFetch('/api/settings', token, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'save',
          botUsername,
          adminPasscode: adminPasscode || undefined,
          botToken: botToken || undefined,
          webhookSecret: webhookSecret || undefined,
          adminChatId,
          retentionDays: Number(retentionDays),
        }),
      });
      setAdminPasscode('');
      setBotToken('');
      setWebhookSecret('');
      setSaveMessage('تنظیمات ربات تلگرام، گذرواژه مدیر و سیاست نگهداری ذخیره شد.');
      await onRefresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات');
    } finally {
      setSaving(false);
    }
  };

  const handlePurgeRetention = async () => {
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      const res = await apiFetch<{
        purged: {
          deletedPhoneRecords: number;
          deletedWebhookUpdates: number;
          deletedExportJobs: number;
        };
      }>('/api/settings', token, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'purge_retention' }),
      });
      setSaveMessage(
        `پاک‌سازی دوره‌ای انجام شد: ${formatPersianNumber(res.purged.deletedPhoneRecords)} رکورد قدیمی، ${formatPersianNumber(res.purged.deletedWebhookUpdates)} وب‌هوک و ${formatPersianNumber(res.purged.deletedExportJobs)} لینک منقضی حذف شدند.`
      );
      await onRefresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'خطا در پاک‌سازی دوره‌ای');
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebhookConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestBusy(true);
    setTestResult(null);
    setWebhookProgress({
      visible: true,
      percent: 25,
      statusText: 'بررسی ساختار پیام تلگرام...',
      state: 'running',
      stepIndex: 0,
    });

    try {
      await new Promise((r) => setTimeout(r, 90));
      setWebhookProgress({
        visible: true,
        percent: 55,
        statusText: 'کنترل تطابق contact.user_id === from.id...',
        state: 'running',
        stepIndex: 1,
      });

      const res = await apiFetch<{
        accepted: boolean;
        maskedPhone?: string;
        result?: string;
      }>('/api/settings', token, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'test_webhook_consent',
          testPhone,
          testSenderUserId: Number(testSenderId),
          testContactUserId: Number(testContactId),
          testCampaignCode,
        }),
      });
      setTestResult({
        ok: true,
        text: `رضایت شماره ${res.maskedPhone} با موفقیت تأیید و ثبت شد (وضعیت: ${res.result}).`,
      });
      setWebhookProgress({
        visible: true,
        percent: 100,
        statusText: 'رضایت مالک شماره در D1 ثبت شد',
        state: 'completed',
        stepIndex: 4,
      });
      await onRefresh();
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'درخواست وب‌هوک رد شد.',
      });
      setWebhookProgress({
        visible: true,
        percent: 50,
        statusText: 'تطابق مالک شماره رد شد',
        state: 'error',
        stepIndex: 1,
      });
    } finally {
      setTestBusy(false);
    }
  };

  const handleCopyWranglerSecrets = async () => {
    const script = [
      'npx wrangler secret put ADMIN_PASSCODE',
      'npx wrangler secret put TELEGRAM_BOT_TOKEN',
      'npx wrangler secret put TELEGRAM_WEBHOOK_SECRET',
      'npx wrangler secret put TELEGRAM_ADMIN_CHAT_ID',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(script);
      setCopiedWrangler(true);
      setTimeout(() => setCopiedWrangler(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const cloudflareVarsStatus = [
    {
      name: 'ADMIN_PASSCODE',
      label: 'رمز عبور مدیر',
      configured: settings.adminClaimed || settings.envPasscodeActive,
    },
    {
      name: 'TELEGRAM_BOT_TOKEN',
      label: 'توکن ربات تلگرام',
      configured: settings.hasBotToken,
    },
    {
      name: 'TELEGRAM_WEBHOOK_SECRET',
      label: 'کلید امن وب‌هوک',
      configured: settings.hasWebhookSecret,
    },
    {
      name: 'TELEGRAM_ADMIN_CHAT_ID',
      label: 'شناسه چت ادمین',
      configured: Boolean(settings.adminChatId),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Telegram Bot & Retention Settings */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Bot className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">پیکربندی ربات تلگرام و متغیرهای کلودفلر</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                هر ۴ کلید اصلی در کلودفلر (Variables and Secrets) و سرور به صورت امن قابل وارد کردن و ذخیره هستند.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {cloudflareVarsStatus.map((item) => (
              <div
                key={item.name}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 flex items-center justify-between gap-2"
              >
                <span dir="ltr" className="font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200">
                  {item.name}
                </span>
                <span
                  className={`shrink-0 font-medium ${
                    item.configured
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {item.configured ? 'تنظیم‌شده' : 'تنظیم‌نشده'}
                </span>
              </div>
            ))}
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label htmlFor="bot-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  نام کاربری ربات (BOT_USERNAME)
                </label>
                <input
                  id="bot-username"
                  type="text"
                  dir="ltr"
                  value={botUsername}
                  onChange={(e) => setBotUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="admin-chat-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  شناسه چت ادمین (TELEGRAM_ADMIN_CHAT_ID)
                </label>
                <input
                  id="admin-chat-id"
                  type="text"
                  dir="ltr"
                  value={adminChatId}
                  onChange={(e) => setAdminChatId(e.target.value)}
                  placeholder="مثلاً 123456789"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label htmlFor="bot-token" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  توکن ربات (TELEGRAM_BOT_TOKEN) {settings.hasBotToken ? '· ثبت‌شده' : ''}
                </label>
                <input
                  id="bot-token"
                  type="password"
                  dir="ltr"
                  value={botToken}
                  onChange={(e) => setBotToken(e.target.value)}
                  placeholder={settings.hasBotToken ? '••••••••••••••' : '123456:ABC-DEF...'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="webhook-secret" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  کلید وب‌هوک (TELEGRAM_WEBHOOK_SECRET) {settings.hasWebhookSecret ? '· ثبت‌شده' : ''}
                </label>
                <input
                  id="webhook-secret"
                  type="password"
                  dir="ltr"
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder={settings.hasWebhookSecret ? '••••••••••••' : 'random-webhook-secret'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label htmlFor="admin-passcode-setting" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  تغییر رمز مدیر (ADMIN_PASSCODE)
                </label>
                <input
                  id="admin-passcode-setting"
                  type="password"
                  dir="ltr"
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder={settings.envPasscodeActive ? 'فعال از متغیر محیطی' : '••••••••'}
                  disabled={settings.envPasscodeActive}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm font-mono disabled:bg-slate-100 dark:disabled:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="retention-days" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  دوره نگهداری خودکار داده‌ها (روز)
                </label>
                <input
                  id="retention-days"
                  type="number"
                  min={1}
                  max={3650}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 text-xs space-y-1">
              <div className="font-medium text-slate-700 dark:text-slate-300">مسیر وب‌هوک ربات (Telegram Webhook):</div>
              <div dir="ltr" className="font-mono text-slate-800 dark:text-slate-200 break-all">
                {settings.webhookUrlPreview}
              </div>
            </div>

            {saveMessage && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{saveMessage}</span>
              </div>
            )}

            {saveError && (
              <div role="alert" className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {saveError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
              </button>

              <button
                type="button"
                onClick={handlePurgeRetention}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>اجرای پاک‌سازی رکوردهای منقضی</span>
              </button>
            </div>
          </form>
        </section>

        {/* Webhook Own-Contact Consent Simulator */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">آزمایشگر منطق وب‌هوک رضایت تلگرام</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                بررسی قانون تطابق مالک شماره (<span className="font-mono">contact.user_id === from.id</span>) و ارتقای شماره به وضعیت تأییدشده
              </p>
            </div>
          </div>

          <form onSubmit={handleTestWebhookConsent} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="test-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  شماره ارسالی مخاطب
                </label>
                <input
                  id="test-phone"
                  type="text"
                  dir="ltr"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="test-camp" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  کد کمپین
                </label>
                <input
                  id="test-camp"
                  type="text"
                  dir="ltr"
                  value={testCampaignCode}
                  onChange={(e) => setTestCampaignCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="test-sender-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  شناسه فرستنده (from.id)
                </label>
                <input
                  id="test-sender-id"
                  type="number"
                  dir="ltr"
                  value={testSenderId}
                  onChange={(e) => setTestSenderId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="test-contact-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  شناسه مالک مخاطب (contact.user_id)
                </label>
                <input
                  id="test-contact-id"
                  type="number"
                  dir="ltr"
                  value={testContactId}
                  onChange={(e) => setTestContactId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {webhookProgress.visible && (
              <StageProgressBar
                title="مراحل بررسی پیام وب‌هوک رضایت"
                percent={webhookProgress.percent}
                statusText={webhookProgress.statusText}
                state={webhookProgress.state}
                stages={webhookStages}
              />
            )}

            {testResult && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  testResult.ok
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                    : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                }`}
              >
                {testResult.text}
              </div>
            )}

            <button
              type="submit"
              disabled={testBusy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>{testBusy ? 'در حال شبیه‌سازی...' : 'ارسال رویداد آزمایشی وب‌هوک'}</span>
            </button>
          </form>
        </section>
      </div>

      {/* Cloudflare Workers + D1 Only Deployment Guide */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                راهنمای استقرار روی کلودفلر (فقط Workers + دیتابیس D1)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                بدون نیاز به R2 یا باکت جانبی؛ کل پنل فارسی، خروجی اکسل/CSV و وب‌هوک تلگرام مستقیماً روی Cloudflare Workers و دیتابیس اختصاصی D1 اجرا می‌شوند.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyWranglerSecrets}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
          >
            {copiedWrangler ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-400">دستورات کلودفلر کپی شد</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>کپی دستورات Secrets کلودفلر</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 rounded-lg p-4 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>۱. ایجاد دیتابیس D1 و مایگریشن</span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              ایجاد دیتابیس اختصاصی D1، جایگذاری <span className="font-mono">database_id</span> در <span className="font-mono">wrangler.toml</span> ریشه و اجرای جداول:
            </p>
            <pre dir="ltr" className="bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 rounded p-2.5 overflow-x-auto font-mono text-[11px]">
{`npx wrangler d1 create optin-numbers-db
npx wrangler d1 migrations apply optin-numbers-db --remote`}
            </pre>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 rounded-lg p-4 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">۲. ثبت ۴ متغیر امنیتی در کلودفلر</div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              در داشبورد کلودفلر (Settings → Variables and Secrets) یا با Wrangler هر ۴ کلید زیر را وارد کنید:
            </p>
            <pre dir="ltr" className="bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 rounded p-2.5 overflow-x-auto font-mono text-[11px]">
{`npx wrangler secret put ADMIN_PASSCODE
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put TELEGRAM_ADMIN_CHAT_ID`}
            </pre>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 rounded-lg p-4 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-slate-100">۳. استقرار کامل پنل + API روی Worker</div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              به عنوان <strong>Cloudflare Worker</strong> (و نه Pages با <span className="font-mono">next build</span>) دپلوی کنید؛ کل پنل + API + D1 یکجا اجرا می‌شوند:
            </p>
            <pre dir="ltr" className="bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 rounded p-2.5 overflow-x-auto font-mono text-[11px]">
{`npx wrangler deploy`}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
