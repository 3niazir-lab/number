'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Download,
  BarChart3,
  Clock,
} from 'lucide-react';
import type {
  Campaign,
  ExportFormat,
  ExportJob,
  QueueProcessingEstimate,
} from '@/lib/domain/types';
import {
  apiFetch,
  downloadAuthenticatedFile,
  formatPersianDate,
  formatPersianNumber,
} from '@/lib/client/api';

interface ExportsViewProps {
  token: string;
  campaigns: Campaign[];
}

const FORMAT_LABELS: Record<ExportFormat, string> = {
  xlsx: 'اکسل (XLSX)',
  csv: 'فهرست CSV',
  txt: 'متنی TXT',
  csv_report: 'گزارش آماری CSV',
};

export default function ExportsView({ token, campaigns }: ExportsViewProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all');
  const [exportsList, setExportsList] = useState<ExportJob[]>([]);
  const [confirmedTotal, setConfirmedTotal] = useState(0);
  const [estimate, setEstimate] = useState<QueueProcessingEstimate | null>(null);
  const [generating, setGenerating] = useState<ExportFormat | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [nowMs, setNowMs] = useState<number>(0);

  const loadExports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        exports: ExportJob[];
        confirmedTotal: number;
        estimate: QueueProcessingEstimate;
      }>('/api/exports', token);
      setExportsList(res.exports);
      setConfirmedTotal(res.confirmedTotal);
      setEstimate(res.estimate);
      setNowMs(Date.now());
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در دریافت فهرست خروجی‌ها.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    apiFetch<{
      exports: ExportJob[];
      confirmedTotal: number;
      estimate: QueueProcessingEstimate;
    }>('/api/exports', token)
      .then((res) => {
        if (!active) return;
        setExportsList(res.exports);
        setConfirmedTotal(res.confirmedTotal);
        setEstimate(res.estimate);
        setNowMs(Date.now());
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'خطا در دریافت فهرست خروجی‌ها.',
        });
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleGenerateAndDownload(format: ExportFormat) {
    setFeedback(null);
    setGenerating(format);
    try {
      const res = await apiFetch<{
        job: ExportJob;
        downloadUrl: string;
      }>('/api/exports', token, {
        method: 'POST',
        body: JSON.stringify({
          format,
          campaignId: selectedCampaignId === 'all' ? null : selectedCampaignId,
        }),
      });

      const ext = format === 'xlsx' ? 'xlsx' : format === 'txt' ? 'txt' : 'csv';
      await downloadAuthenticatedFile(
        res.downloadUrl,
        token,
        `telegram-${format}.${ext}`
      );
      await loadExports();
      setFeedback({
        type: 'success',
        text: `فایل ${FORMAT_LABELS[format]} با ${formatPersianNumber(res.job.record_count)} رکورد آماده و دانلود شد.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تولید خروجی ناموفق بود.',
      });
    } finally {
      setGenerating(null);
    }
  }

  async function handleRedownload(job: ExportJob) {
    setFeedback(null);
    try {
      const ext =
        job.format === 'xlsx' ? 'xlsx' : job.format === 'txt' ? 'txt' : 'csv';
      await downloadAuthenticatedFile(
        `/api/exports/${job.id}/download?token=${encodeURIComponent(job.download_token)}`,
        token,
        `telegram-${job.format}-${job.id.slice(0, 8)}.${ext}`
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'دانلود فایل انجام نشد.',
      });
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

      {/* Generator Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              مرکز خروجی اکسل، CSV و TXT
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              خروجی‌های شماره فقط شامل رکوردهای <span className="font-mono">telegram_confirmed</span> است (تعداد کل قابل صدور:{' '}
              <strong className="text-slate-800 dark:text-slate-200 tabular-nums">
                {formatPersianNumber(confirmedTotal)}
              </strong>
              ).
            </p>
          </div>

          <div className="w-full sm:w-64">
            <label htmlFor="export-campaign-select" className="sr-only">
              انتخاب کمپین برای خروجی
            </label>
            <select
              id="export-campaign-select"
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="all">همه کمپین‌ها</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatPersianNumber(c.confirmed_count)} تاییدشده)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            disabled={generating !== null}
            onClick={() => handleGenerateAndDownload('xlsx')}
            className="p-4 text-right bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl transition-colors flex flex-col justify-between gap-3 disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-mono text-slate-400 dark:text-slate-500">XLSX</span>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">خروجی اکسل (XLSX)</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                تک‌شیت Verified Numbers با ستون Phone Number
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={generating !== null}
            onClick={() => handleGenerateAndDownload('csv')}
            className="p-4 text-right bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl transition-colors flex flex-col justify-between gap-3 disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <Download className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <span className="text-xs font-mono text-slate-400 dark:text-slate-500">CSV</span>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                خروجی سریع CSV شماره‌ها
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                تک‌ستون استاندارد phone_e164 بدون اطلاعات اضافی
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={generating !== null}
            onClick={() => handleGenerateAndDownload('csv_report')}
            className="p-4 text-right bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl transition-colors flex flex-col justify-between gap-3 disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <BarChart3 className="w-5 h-5 text-slate-700 dark:text-slate-300" />
              <span className="text-xs font-mono text-slate-400 dark:text-slate-500">REPORT CSV</span>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                گزارش سریع CSV کمپین‌ها
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                آمار تجمیعی کمپین‌ها با پشتیبانی UTF-8 اکسل فارسی
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={generating !== null}
            onClick={() => handleGenerateAndDownload('txt')}
            className="p-4 text-right bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl transition-colors flex flex-col justify-between gap-3 disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <FileText className="w-5 h-5 text-slate-700 dark:text-slate-300" />
              <span className="text-xs font-mono text-slate-400 dark:text-slate-500">TXT</span>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">خروجی متنی (TXT)</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                یک شماره E.164 در هر خط برای ابزارهای استاندارد
              </p>
            </div>
          </button>
        </div>

        {estimate && (
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Clock className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
            <span>
              زمان تخمینی تولید فایل برای {formatPersianNumber(estimate.exportRecordsCount)} رکورد تایید شده:{' '}
              <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                {formatPersianNumber(estimate.estimatedExportSeconds)} ثانیه
              </strong>{' '}
              (لینک‌های دانلود پس از ۱۵ دقیقه منقضی می‌شوند)
            </span>
          </div>
        )}
      </section>

      {/* Export History & R2 Expiring Links */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            تاریخچه فایل‌های خروجی (ذخیره‌سازی موقت R2)
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-medium">فرمت</th>
                <th className="py-3 px-4 font-medium">کمپین</th>
                <th className="py-3 px-4 font-medium">تعداد ردیف</th>
                <th className="py-3 px-4 font-medium">تاریخ ساخت</th>
                <th className="py-3 px-4 font-medium">انقضای لینک</th>
                <th className="py-3 px-4 font-medium text-left">دانلود</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    در حال بارگذاری...
                  </td>
                </tr>
              ) : exportsList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    هنوز خروجی ایجاد نشده است. یکی از فرمت‌های بالا را انتخاب کنید.
                  </td>
                </tr>
              ) : (
                exportsList.map((job) => {
                  const isExpired =
                    nowMs > 0 && new Date(job.expires_at).getTime() < nowMs;
                  return (
                    <tr key={job.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 text-xs font-medium text-slate-900 dark:text-slate-100">
                        {FORMAT_LABELS[job.format] ?? job.format}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {job.campaign_name ?? 'همه کمپین‌ها'}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-slate-800 dark:text-slate-200">
                        {formatPersianNumber(job.record_count)}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {formatPersianDate(job.created_at)}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {isExpired ? 'منقضی شده' : formatPersianDate(job.expires_at)}
                      </td>
                      <td className="py-3 px-4 text-left">
                        <button
                          type="button"
                          disabled={isExpired}
                          onClick={() => handleRedownload(job)}
                          className="h-8 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>دانلود</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
