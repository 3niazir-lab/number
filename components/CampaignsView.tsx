'use client';

import React, { useState } from 'react';
import {
  Plus,
  Copy,
  Check,
  Play,
  Pause,
  CheckCheck,
  Trash2,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type { Campaign, CampaignStatus } from '@/lib/domain/types';
import { buildTelegramBotDeepLink } from '@/lib/domain/telegram';
import { calculateCampaignProgress } from '@/lib/domain/campaign';
import { apiFetch, formatPersianDate, formatPersianNumber } from '@/lib/client/api';

interface CampaignsViewProps {
  token: string;
  campaigns: Campaign[];
  botUsername: string;
  onRefresh: () => Promise<void>;
}

const STATUS_TEXT: Record<CampaignStatus, string> = {
  draft: 'پیش‌نویس',
  collecting: 'در حال جمع‌آوری',
  paused: 'متوقف شده',
  completed: 'تکمیل شده',
  cancelled: 'لغو شده',
};

export default function CampaignsView({
  token,
  campaigns,
  botUsername,
  onRefresh,
}: CampaignsViewProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [targetCount, setTargetCount] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [simPhone, setSimPhone] = useState('09123456789');
  const [simCampaignCode, setSimCampaignCode] = useState(
    campaigns[0]?.code ?? ''
  );
  const [simMismatchUser, setSimMismatchUser] = useState(false);
  const [simSubmitting, setSimSubmitting] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (name.trim().length < 3) {
      setFeedback({ type: 'error', text: 'نام کمپین باید حداقل ۳ کاراکتر باشد.' });
      return;
    }

    const parsedTarget = targetCount.trim()
      ? Math.floor(Number(targetCount))
      : null;
    if (
      targetCount.trim() &&
      (!Number.isFinite(parsedTarget) || (parsedTarget ?? 0) < 1)
    ) {
      setFeedback({
        type: 'error',
        text: 'هدف تعداد تایید باید یک عدد صحیح مثبت باشد.',
      });
      return;
    }

    setCreating(true);
    try {
      await apiFetch('/api/campaigns', token, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim() || undefined,
          targetCount: parsedTarget,
        }),
      });
      setName('');
      setCode('');
      setTargetCount('');
      setFeedback({ type: 'success', text: 'کمپین جدید با موفقیت ایجاد شد.' });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در ایجاد کمپین.',
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleStatusChange(id: string, status: CampaignStatus) {
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; notificationSent?: boolean }>(
        `/api/campaigns/${id}`,
        token,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }
      );
      await onRefresh();
      if (status === 'completed' && res.notificationSent) {
        setFeedback({
          type: 'success',
          text: 'کمپین تکمیل شد و اعلان تلگرام به مدیر ارسال گردید.',
        });
      } else {
        setFeedback({ type: 'success', text: 'وضعیت کمپین به‌روزرسانی شد.' });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در تغییر وضعیت.',
      });
    }
  }

  async function handleDelete(cmp: Campaign) {
    setFeedback(null);
    try {
      await apiFetch(`/api/campaigns/${cmp.id}`, token, { method: 'DELETE' });
      await onRefresh();
      setFeedback({
        type: 'success',
        text: `کمپین «${cmp.name}» و رکوردهای مرتبط حذف شدند.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در حذف کمپین.',
      });
    }
  }

  async function handleCopyLink(cmp: Campaign) {
    const link = buildTelegramBotDeepLink(botUsername, cmp.code);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(cmp.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'کپی لینک در کلیپ‌بورد انجام نشد.' });
    }
  }

  async function handleSimulateOptIn(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSimSubmitting(true);
    try {
      const targetCode =
        simCampaignCode || campaigns.find((c) => c.status === 'collecting')?.code || '';
      const res = await apiFetch<{ ok: boolean; status: string }>(
        '/api/webhook/simulate',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            phoneNumber: simPhone,
            senderUserId: 77112233,
            contactUserId: simMismatchUser ? 99999999 : 77112233,
            campaignCode: targetCode,
          }),
        }
      );
      await onRefresh();
      setFeedback({
        type: 'success',
        text:
          res.status === 'upgraded'
            ? 'شماره قبلی (در انتظار تایید) پس از اشتراک‌گذاری تماس به «تایید شده در تلگرام» ارتقا یافت.'
            : 'تایید تماس تلگرام با موفقیت ثبت و یکتاسازی شد.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تایید تماس ناموفق بود.',
      });
    } finally {
      setSimSubmitting(false);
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

      {/* Create Campaign Form */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
          ایجاد کمپین تایید شماره جدید
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
          پس از ساخت کمپین، لینک اختصاصی ربات تلگرام را در اختیار مشتریان خود قرار دهید تا با دکمه اشتراک شماره اقدام کنند.
        </p>

        <form
          onSubmit={handleCreate}
          className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-5">
            <label
              htmlFor="campaign-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              عنوان کمپین
            </label>
            <input
              id="campaign-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلاً: تایید عضویت باشگاه مشتریان بهار"
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              required
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="campaign-code"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              کد یکتا (اختیاری)
            </label>
            <input
              id="campaign-code"
              type="text"
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="SPRING_2026"
              className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="campaign-target"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              هدف تایید (اختیاری)
            </label>
            <input
              id="campaign-target"
              type="number"
              min={1}
              max={10000000}
              dir="ltr"
              value={targetCount}
              onChange={(e) => setTargetCount(e.target.value)}
              placeholder="مثلاً 500"
              className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={creating}
              className="w-full h-10 px-4 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{creating ? 'در حال ثبت...' : 'ایجاد کمپین'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Campaigns List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            فهرست کمپین‌ها ({formatPersianNumber(campaigns.length)})
          </h2>
        </div>

        {campaigns.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            هنوز هیچ کمپینی ثبت نشده است.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {campaigns.map((cmp) => {
              const deepLink = buildTelegramBotDeepLink(botUsername, cmp.code);
              const progress = calculateCampaignProgress(cmp);
              return (
                <div
                  key={cmp.id}
                  data-testid={`campaign-card-${cmp.code}`}
                  className="p-5 flex flex-col gap-4 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {cmp.name}
                        </h3>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          {STATUS_TEXT[cmp.status]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono text-slate-700 dark:text-slate-300" dir="ltr">
                          {cmp.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                          {formatPersianNumber(cmp.confirmed_count)} تاییدشده
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatPersianNumber(cmp.not_verified_count)} در انتظار تایید
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          کل: {formatPersianNumber(cmp.total_count)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>ساخت: {formatPersianDate(cmp.created_at)}</span>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <code
                          dir="ltr"
                          className="text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded truncate max-w-xs sm:max-w-md"
                        >
                          {deepLink}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyLink(cmp)}
                          aria-label={`کپی لینک ربات برای ${cmp.name}`}
                          className="h-8 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          {copiedId === cmp.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>کپی شد</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>کپی لینک ربات</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {cmp.status !== 'collecting' && cmp.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(cmp.id, 'collecting')}
                          className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 text-emerald-600" />
                          <span>فعال‌سازی</span>
                        </button>
                      )}

                      {cmp.status === 'collecting' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(cmp.id, 'paused')}
                          className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Pause className="w-3.5 h-3.5 text-amber-600" />
                          <span>توقف</span>
                        </button>
                      )}

                      {cmp.status !== 'completed' && cmp.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(cmp.id, 'completed')}
                          className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <CheckCheck className="w-3.5 h-3.5 text-sky-600" />
                          <span>تکمیل کمپین</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDelete(cmp)}
                        aria-label={`حذف کمپین ${cmp.name}`}
                        className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/60 text-red-700 dark:text-red-400 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>

                  {/* Campaign Progress Bar Box */}
                  <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-lg p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                        <span>
                          {progress.mode === 'target' && progress.target
                            ? `روند پیشرفت هدف (${formatPersianNumber(progress.confirmed)} از ${formatPersianNumber(progress.target)} شماره)`
                            : 'روند تایید کمپین'}
                        </span>
                        {progress.mode === 'target' &&
                          progress.remainingToTarget !== null &&
                          progress.remainingToTarget > 0 && (
                            <span className="text-slate-500 dark:text-slate-400 font-normal tabular-nums">
                              ({formatPersianNumber(progress.remainingToTarget)} باقی‌مانده)
                            </span>
                          )}
                      </div>

                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-slate-500 dark:text-slate-400">
                          {progress.total === 0
                            ? 'بدون شماره ثبت‌شده'
                            : `${formatPersianNumber(progress.confirmed)} تایید / ${formatPersianNumber(progress.notVerified)} در انتظار`}
                        </span>
                        <span className="font-bold text-sky-700 dark:text-sky-400">
                          {formatPersianNumber(progress.progressPercent)}٪
                        </span>
                      </div>
                    </div>

                    <div
                      role="progressbar"
                      aria-label={`نوار پیشرفت کمپین ${cmp.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress.progressPercent}
                      className="w-full h-2.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden flex"
                    >
                      <div
                        className={`h-full transition-all duration-300 ${
                          cmp.status === 'completed' || progress.progressPercent === 100
                            ? 'bg-emerald-600 dark:bg-emerald-500'
                            : 'bg-sky-600 dark:bg-sky-500'
                        }`}
                        style={{ width: `${progress.progressPercent}%` }}
                      />
                      {progress.mode === 'ratio' &&
                        progress.pendingSharePercent > 0 && (
                          <div
                            className="h-full bg-amber-400/70 dark:bg-amber-500/50 transition-all duration-300"
                            style={{ width: `${progress.pendingSharePercent}%` }}
                          />
                        )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Consent-Based Telegram Bot Webhook Verifier */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              آزمایش وب‌هوک اشتراک‌گذاری شماره ربات تلگرام
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              این بخش مسیر دریافت پیام <span className="font-mono">request_contact</span> تلگرام، بررسی مالکیت فرستنده، تبدیل به E.164 و حذف خودکار شناسه کاربر تلگرام را به‌صورت واقعی آزمایش می‌کند.
            </p>
          </div>
        </div>

        <form onSubmit={handleSimulateOptIn} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              <label
                htmlFor="sim-phone"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                شماره تلفن ارسالی توسط کاربر
              </label>
              <input
                id="sim-phone"
                type="text"
                dir="ltr"
                value={simPhone}
                onChange={(e) => setSimPhone(e.target.value)}
                placeholder="09123456789"
                className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                required
              />
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="sim-campaign"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                کمپین مقصد
              </label>
              <select
                id="sim-campaign"
                value={simCampaignCode}
                onChange={(e) => setSimCampaignCode(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={simSubmitting || campaigns.length === 0}
                className="w-full h-10 px-4 bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 text-white dark:text-slate-900 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{simSubmitting ? 'در حال بررسی...' : 'ثبت تست تایید'}</span>
              </button>
            </div>
          </div>

          <div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={simMismatchUser}
                onChange={(e) => setSimMismatchUser(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-500"
              />
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                شبیه‌سازی ارسال شماره فرد دیگر (تست رد شدن خودکار در وب‌هوک)
              </span>
            </label>
          </div>
        </form>
      </section>
    </div>
  );
}
