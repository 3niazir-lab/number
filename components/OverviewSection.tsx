'use client';

import React from 'react';
import {
  CheckCircle2,
  Clock,
  Megaphone,
  Database,
  ArrowUpLeft,
  FileSpreadsheet,
  Download,
  ShieldAlert,
} from 'lucide-react';
import {
  formatPersianDate,
  formatPersianNumber,
  type CampaignItem,
  type NavTab,
  type OverviewMetrics,
} from '@/lib/client-api';

interface OverviewSectionProps {
  metrics: OverviewMetrics;
  campaigns: CampaignItem[];
  onNavigate: (tab: NavTab) => void;
  onQuickXlsxExport: () => void;
  onQuickCsvExport: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  collecting: 'در حال جمع‌آوری',
  draft: 'پیش‌نویس',
  completed: 'تکمیل‌شده',
  cancelled: 'لغوشده',
};

export function OverviewSection({
  metrics,
  campaigns,
  onNavigate,
  onQuickXlsxExport,
  onQuickCsvExport,
}: OverviewSectionProps) {
  const confirmationRate =
    metrics.total_records > 0
      ? Math.round((metrics.confirmed_count / metrics.total_records) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Consent Policy Clarity Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              اصول راستی‌آزمایی مبتنی بر رضایت در کلودفلر D1
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              تنها شماره‌هایی که مالک آن‌ها شخصاً در ربات تلگرام دکمه اشتراک‌گذاری شماره را لمس کند به وضعیت{' '}
              <span className="font-mono text-emerald-700 dark:text-emerald-400 font-medium">telegram_confirmed</span>{' '}
              منتقل می‌شوند. شماره‌های تولیدشده از بازه یا اکسل در وضعیت{' '}
              <span className="font-mono text-amber-700 dark:text-amber-400 font-medium">not_verified</span>{' '}
              باقی می‌مانند و هرگز به معنی نداشتن حساب تلگرام نیستند.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('builder')}
          className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
        >
          <FileSpreadsheet className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <span>ساخت شماره و ورودی اکسل</span>
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
            <span>تأییدشده در تلگرام</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatPersianNumber(metrics.confirmed_count)}
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            <span>نرخ رضایت ثبت‌شده: </span>
            <span className="font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatPersianNumber(confirmationRate)}٪
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
            <span>در انتظار رضایت (not_verified)</span>
            <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatPersianNumber(metrics.not_verified_count)}
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            شامل ورودی اکسل و مولد بازه شماره
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
            <span>کل رکوردهای دیتابیس D1</span>
            <Database className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatPersianNumber(metrics.total_records)}
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            یکتا و بدون تکرار (E.164)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
            <span>کمپین‌های فعال</span>
            <Megaphone className="w-4 h-4 text-slate-700 dark:text-slate-300" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatPersianNumber(metrics.active_campaigns)}
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>از مجموع {formatPersianNumber(metrics.total_campaigns)} کمپین</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{formatPersianNumber(metrics.completed_campaigns)} تکمیل‌شده</span>
          </div>
        </div>
      </div>

      {/* Main 2-Column Overview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Active Campaigns & D1 ETA */}
        <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">وضعیت کمپین‌ها</h2>
            <button
              type="button"
              onClick={() => onNavigate('campaigns')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 flex items-center gap-1 cursor-pointer"
            >
              <span>مدیریت همه</span>
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          {campaigns.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              هنوز کمپینی ایجاد نشده است. اولین کمپین را بسازید.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {campaigns.slice(0, 5).map((camp) => {
                const ratio =
                  camp.total_count > 0
                    ? Math.round((camp.confirmed_count / camp.total_count) * 100)
                    : 0;
                return (
                  <div key={camp.id} className="p-5 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{camp.name}</h3>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
                          <span className="font-mono text-slate-700 dark:text-slate-300">{camp.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{STATUS_LABELS[camp.status] || camp.status}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatPersianDate(camp.created_at)}</span>
                        </div>
                      </div>
                      <div className="text-left tabular-nums">
                        <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                          {formatPersianNumber(camp.confirmed_count)}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {' '}
                          تأییدشده از {formatPersianNumber(camp.total_count)}
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all"
                        style={{ width: `${ratio}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* D1 Processing & Export Time Estimate */}
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <span>زمان تخمینی واکشی D1 و تولید فایل خروجی فعلی: </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                حدود {formatPersianNumber(metrics.queueEstimate.estimatedExportMs)} میلی‌ثانیه
              </span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="tabular-nums">
                پردازش دسته‌ای D1: {formatPersianNumber(metrics.queueEstimate.estimatedQueueBatchSeconds)} ثانیه
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onQuickXlsxExport}
                className="text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>خروجی اکسل فوری</span>
              </button>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={onQuickCsvExport}
                className="text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer whitespace-nowrap"
              >
                <span>CSV تأییدشده‌ها</span>
              </button>
            </div>
          </div>
        </section>

        {/* Recent Confirmed Opt-ins (Masked) */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">آخرین تأییدهای رضایت</h2>
            <button
              type="button"
              onClick={() => onNavigate('directory')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer"
            >
              بانک شماره‌ها
            </button>
          </div>

          {metrics.recentConfirmed.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400 flex-1 flex items-center justify-center">
              هنوز شماره تأییدشده‌ای ثبت نشده است.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
              {metrics.recentConfirmed.map((rec) => (
                <div key={rec.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div
                      dir="ltr"
                      className="text-sm font-mono font-medium text-slate-900 dark:text-slate-100 text-right tabular-nums"
                    >
                      {rec.masked_phone}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {rec.campaign_name}
                    </div>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                    {formatPersianDate(rec.consent_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
