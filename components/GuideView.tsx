'use client';

import React, { useState } from 'react';
import {
  KeyRound,
  RefreshCw,
  Copy,
  Check,
  Bot,
  MessageSquare,
  Globe,
  BookOpen,
} from 'lucide-react';
import type { SystemSettings } from '@/lib/domain/types';

interface GuideViewProps {
  settings: SystemSettings;
}

function generateSecureSecret(length = 48): string {
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export default function GuideView({ settings }: GuideViewProps) {
  const [generatedSecret, setGeneratedSecret] = useState(
    'tg_sec_click_generate_above_for_new_key'
  );
  const [workerDomain, setWorkerDomain] = useState(
    'https://telegram-optin-number-manager.YOUR_SUBDOMAIN.workers.dev'
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  const cleanDomain = workerDomain.trim().replace(/\/+$/, '');
  const setWebhookCurl = `curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "${cleanDomain}/webhook/telegram/${settings.webhook_secret_path}",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>"
  }'`;

  return (
    <div className="space-y-6">
      {/* Section 1: Site Workflow Guide */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            راهنمای گام‌به‌گام کار با سایت
          </h2>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <li className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              ۱. ایجاد کمپین و دریافت لینک ربات
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              در منوی «کمپین‌ها و ربات» یک کمپین بسازید. برای هر کمپین یک کد یکتا و لینک اختصاصی{' '}
              <span className="font-mono" dir="ltr">t.me/Bot?start=CODE</span> ساخته می‌شود.
            </p>
          </li>

          <li className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              ۲. تایید رضایت‌محور توسط مشتری در تلگرام
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              مشتری لینک ربات را باز کرده و دکمه «اشتراک‌گذاری شماره من» را می‌زند. سیستم فقط در صورت تطابق مالک مخاطب، شماره E.164 را با وضعیت تاییدشده ذخیره می‌کند.
            </p>
          </li>

          <li className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              ۳. ورودی اکسل و تولید رنج شماره
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              در «شماره‌ها و ورودی اکسل» فایل‌های <span className="font-mono">.xlsx/.csv</span> را با یکتاسازی خودکار وارد کنید یا در «تولید رنج شماره» از شماره شروع تا پایان رنج بسازید و خروجی بگیرید.
            </p>
          </li>

          <li className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              ۴. خروجی اکسل، CSV سریع و TXT
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              از دکمه بالای صفحه «خروجی سریع CSV» یا بخش «مرکز خروجی‌ها» فایل اکسل تک‌شیت، CSV تک‌ستون، گزارش آماری کمپین‌ها یا TXT را دانلود کنید.
            </p>
          </li>
        </ol>
      </section>

      {/* Section 2: TELEGRAM_WEBHOOK_SECRET Generator & Guide */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            راهنمای ساخت و تنظیم TELEGRAM_WEBHOOK_SECRET
          </h2>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          مقدار <span className="font-mono font-semibold">TELEGRAM_WEBHOOK_SECRET</span> یک کلید تصادفی امن (بین ۱ تا ۲۵۶ کاراکتر از حروف انگلیسی، اعداد، <span className="font-mono">_</span> و <span className="font-mono">-</span>) است که خودتان می‌سازید و هنگام ثبت وب‌هوک به تلگرام می‌دهید تا فقط درخواست‌های واقعی تلگرام به سرور شما برسد.
        </p>

        <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <code
            dir="ltr"
            className="text-xs font-mono text-slate-900 dark:text-slate-100 break-all"
          >
            {generatedSecret}
          </code>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setGeneratedSecret(generateSecureSecret(48))}
              className="h-9 px-3 text-xs font-medium bg-sky-600 hover:bg-sky-700 text-white rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تولید کلید تصادفی امن</span>
            </button>
            <button
              type="button"
              onClick={() => copyText('secret', generatedSecret)}
              className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedId === 'secret' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedId === 'secret' ? 'کپی شد' : 'کپی'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Section 3: TELEGRAM_BOT_TOKEN & ADMIN_CHAT_ID */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Bot className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              دریافت TELEGRAM_BOT_TOKEN از BotFather
            </h2>
          </div>
          <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
            <li>
              در تلگرام ربات رسمی <span className="font-mono" dir="ltr">@BotFather</span> را باز کنید.
            </li>
            <li>
              دستور <span className="font-mono" dir="ltr">/newbot</span> را ارسال کرده و نام و نام‌کاربری ربات (منتهی به <span className="font-mono">bot</span>) را انتخاب کنید.
            </li>
            <li>
              توکن ارسالی (به‌شکل <span className="font-mono" dir="ltr">123456:ABC-DEF...</span>) را کپی و در Secrets کلودفلر یا محیط سرور به‌عنوان <span className="font-mono">TELEGRAM_BOT_TOKEN</span> ذخیره کنید.
            </li>
            <li>
              نام کاربری ربات را در منوی «تنظیمات و کلودفلر» وارد کنید تا لینک کمپین‌ها با آن ساخته شود.
            </li>
          </ol>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              دریافت TELEGRAM_ADMIN_CHAT_ID (اعلان تکمیل)
            </h2>
          </div>
          <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
            <li>
              ابتدا از اکانت ادمین خودتان یک بار ربات ساخته‌شده را با <span className="font-mono" dir="ltr">/start</span> اجرا کنید (در غیر این صورت ربات اجازه پیام به شما را ندارد).
            </li>
            <li>
              ربات <span className="font-mono" dir="ltr">@userinfobot</span> را باز کرده و عدد <span className="font-mono">Id</span> خودتان را بردارید.
            </li>
            <li>
              یا آدرس <span className="font-mono" dir="ltr">api.telegram.org/bot&lt;TOKEN&gt;/getUpdates</span> را باز کرده و مقدار <span className="font-mono">chat.id</span> را کپی کنید.
            </li>
            <li>
              این عدد را در بخش «شناسه چت ادمین» در تنظیمات ثبت کنید تا پس از تکمیل هر کمپین، اعلان دریافت کنید.
            </li>
          </ol>
        </section>
      </div>

      {/* Section 4: Interactive Webhook Registration Command */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-slate-700 dark:text-slate-300" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            ثبت نهایی Webhook ربات روی دامنه Cloudflare Worker
          </h2>
        </div>

        <div>
          <label
            htmlFor="guide-worker-domain"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
          >
            آدرس Worker یا دامنه سایت شما
          </label>
          <input
            id="guide-worker-domain"
            type="url"
            dir="ltr"
            value={workerDomain}
            onChange={(e) => setWorkerDomain(e.target.value)}
            className="w-full max-w-xl h-10 px-3 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="relative">
          <pre
            dir="ltr"
            className="text-xs font-mono bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 p-4 rounded-lg overflow-x-auto leading-relaxed"
          >
            {setWebhookCurl}
          </pre>
          <button
            type="button"
            onClick={() => copyText('curl', setWebhookCurl)}
            className="mt-3 h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5"
          >
            {copiedId === 'curl' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedId === 'curl' ? 'دستور کپی شد' : 'کپی دستور تنظیم Webhook'}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
