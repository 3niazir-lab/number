'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  FolderKanban,
  ArrowUpLeft,
} from 'lucide-react';
import type {
  Campaign,
  QueueProcessingEstimate,
  SystemSettings,
} from '@/lib/domain/types';
import { formatPersianDate, formatPersianNumber } from '@/lib/client/api';
import { calculateCampaignProgress } from '@/lib/domain/campaign';

interface OverviewRecentItem {
  id: string;
  phone_masked: string;
  campaign_id: string;
  campaign_name?: string;
  campaign_code?: string;
  status: 'telegram_confirmed' | 'not_verified';
  consent_at: string | null;
  source: string;
  created_at: string;
}

interface OverviewViewProps {
  summary: {
    confirmedTotal: number;
    notVerifiedTotal: number;
    totalRecords: number;
    collectingCampaigns: number;
    totalCampaigns: number;
  };
  campaigns: Campaign[];
  recentNumbers: OverviewRecentItem[];
  estimate: QueueProcessingEstimate;
  settings: SystemSettings;
  onNavigate: (
    tab:
      | 'campaigns'
      | 'numbers'
      | 'generator'
      | 'exports'
      | 'guide'
      | 'logs'
      | 'settings'
  ) => void;
  onQuickCsvExport: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'پیش‌نویس',
  collecting: 'در حال جمع‌آوری',
  paused: 'متوقف شده',
  completed: 'تکمیل شده',
  cancelled: 'لغو شده',
};

function sourceLabel(source: string): string {
  if (source === 'telegram_contact_share') return 'اشتراک تماس تلگرام';
  if (source === 'excel_import') return 'ورودی اکسل';
  if (source === 'range_generator') return 'تولید رنج شماره';
  return 'ورودی CSV';
}

export default function OverviewView({
  summary,
  campaigns,
  recentNumbers,
  estimate,
  onNavigate,
  onQuickCsvExport,
}: OverviewViewProps) {
  const confirmationRate =
    summary.totalRecords > 0
      ? Math.round((summary.confirmedTotal / summary.totalRecords) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <section
        aria-label="شاخص‌های کلیدی سامانه"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3">
            <span>تایید شده در تلگرام</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatPersianNumber(summary.confirmedTotal)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            نرخ تایید رضایت‌محور: {formatPersianNumber(confirmationRate)}٪
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3">
            <span>در انتظار تایید (not_verified)</span>
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatPersianNumber(summary.notVerifiedTotal)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            هنوز شماره خود را با ربات به اشتراک نگذاشته‌اند
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3">
            <span>کل رکوردهای دیتابیس D1</span>
            <Database className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatPersianNumber(summary.totalRecords)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            یکتاسازی خودکار بر اساس شماره E.164
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3">
            <span>کمپین‌های فعال</span>
            <FolderKanban className="w-4 h-4 text-slate-700 dark:text-slate-300" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatPersianNumber(summary.collectingCampaigns)}{' '}
            <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
              از {formatPersianNumber(summary.totalCampaigns)}
            </span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            دریافت خودکار از طریق وب‌هوک ربات
          </p>
        </div>
      </section>

      {/* Main Split: Campaign Progress + Queue Processing Estimate */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                وضعیت کمپین‌های تایید شماره
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                تفکیک دقیق شماره‌های تاییدشده توسط کاربر در برابر رکوردهای در انتظار
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('campaigns')}
              className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 min-h-[36px] px-2"
            >
              <span>مدیریت کمپین‌ها</span>
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          {campaigns.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              هنوز کمپینی ایجاد نشده است. از بخش کمپین‌ها اولین کمپین خود را بسازید.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {campaigns.slice(0, 5).map((cmp) => {
                const progress = calculateCampaignProgress(cmp);
                return (
                  <div key={cmp.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {cmp.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                          <span className="font-mono" dir="ltr">
                            {cmp.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{STATUS_LABELS[cmp.status] ?? cmp.status}</span>
                        </p>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums shrink-0 flex items-center gap-2">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatPersianNumber(cmp.confirmed_count)} تاییدشده
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">/</span>
                        <span>
                          {formatPersianNumber(cmp.not_verified_count)} در انتظار
                        </span>
                        <span className="font-bold text-sky-700 dark:text-sky-400">
                          ({formatPersianNumber(progress.progressPercent)}٪)
                        </span>
                      </div>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`پیشرفت کمپین ${cmp.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress.progressPercent}
                      className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex"
                    >
                      <div
                        className="h-full bg-sky-600 dark:bg-sky-500 transition-all duration-300"
                        style={{ width: `${progress.progressPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              زمان‌بندی صف‌ها و تولید خروجی
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              برآورد توان عملیاتی Cloudflare Queues و تولید فایل در R2
            </p>

            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <dt className="text-slate-600 dark:text-slate-400">رکوردهای در صف پردازش</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatPersianNumber(estimate.queuedRecordsCount)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <dt className="text-slate-600 dark:text-slate-400">تعداد قابل صدور (تایید شده)</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatPersianNumber(estimate.exportRecordsCount)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <dt className="text-slate-600 dark:text-slate-400">زمان تخمینی تولید فایل</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatPersianNumber(estimate.totalProcessingSeconds)} ثانیه
                </dd>
              </div>
            </dl>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-4 leading-relaxed">
              {estimate.noteFa}
            </p>
          </div>

          <div className="pt-5 mt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
            <button
              type="button"
              onClick={onQuickCsvExport}
              className="w-full h-10 px-4 bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>خروجی سریع CSV شماره‌های تایید شده</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('generator')}
              className="w-full h-10 px-4 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              تولید رنج شماره (از شماره تا شماره)
            </button>
          </div>
        </section>
      </div>

      {/* Recent Activity Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              آخرین رکوردهای ثبت‌شده
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              شماره‌ها به‌صورت پیش‌فرض جهت حفظ حریم خصوصی ماسک نمایش داده می‌شوند
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('numbers')}
            className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 whitespace-nowrap shrink-0"
          >
            مشاهده همه رکوردها
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-medium">شماره تلفن</th>
                <th className="py-3 px-4 font-medium">وضعیت تایید</th>
                <th className="py-3 px-4 font-medium">کمپین</th>
                <th className="py-3 px-4 font-medium">منبع ثبت</th>
                <th className="py-3 px-4 font-medium">زمان ثبت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentNumbers.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
                    {row.phone_masked}
                  </td>
                  <td className="py-3 px-4">
                    {row.status === 'telegram_confirmed' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>تایید شده در تلگرام</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                        <Clock className="w-3.5 h-3.5" />
                        <span>در انتظار تایید</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                    {row.campaign_name ?? '—'}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                    {sourceLabel(row.source)}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatPersianDate(row.consent_at ?? row.created_at)}
                  </td>
                </tr>
              ))}
              {recentNumbers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    هنوز رکوردی ثبت نشده است.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
