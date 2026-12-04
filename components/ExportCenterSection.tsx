'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  FileDown,
  Download,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import {
  apiFetch,
  formatPersianDate,
  formatPersianNumber,
  type CampaignItem,
  type ExportFormat,
  type ExportJobItem,
} from '@/lib/client-api';
import { StageProgressBar, type ProgressStageItem } from './StageProgressBar';

interface ExportCenterSectionProps {
  token: string;
  campaigns: CampaignItem[];
}

const FORMAT_LABELS: Record<ExportFormat, string> = {
  xlsx: 'فایل اکسل (XLSX)',
  csv: 'فایل CSV شماره‌های تأییدشده',
  txt: 'فایل متنی (TXT)',
  report_csv: 'گزارش سریع CSV کمپین‌ها',
};

export function ExportCenterSection({ token, campaigns }: ExportCenterSectionProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all');
  const [jobs, setJobs] = useState<ExportJobItem[]>([]);
  const [confirmedCount, setConfirmedCount] = useState(0);
  const [estimateMs, setEstimateMs] = useState(120);
  const [busyFormat, setBusyFormat] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastDownloadUrl, setLastDownloadUrl] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<{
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

  const exportStages: ProgressStageItem[] = useMemo(() => {
    const labels = [
      '۱. فیلتر شماره‌های تأییدشده',
      '۲. تولید ساختار فایل',
      '۳. امضای لینک دانلود امن',
      '۴. آماده دریافت',
    ];
    return labels.map((label, idx) => {
      if (exportProgress.state === 'error' && idx === exportProgress.stepIndex) {
        return { id: String(idx), label, status: 'error' };
      }
      if (exportProgress.state === 'completed' || idx < exportProgress.stepIndex) {
        return { id: String(idx), label, status: 'done' };
      }
      if (exportProgress.state === 'running' && idx === exportProgress.stepIndex) {
        return { id: String(idx), label, status: 'active' };
      }
      return { id: String(idx), label, status: 'pending' };
    });
  }, [exportProgress]);

  const loadJobs = useCallback(async () => {
    try {
      const res = await apiFetch<{
        jobs: ExportJobItem[];
        confirmedCount: number;
        estimate: { estimatedExportMs: number };
      }>('/api/exports', token);
      setJobs(res.jobs);
      setConfirmedCount(res.confirmedCount);
      setEstimateMs(res.estimate.estimatedExportMs);
    } catch {
      // ignore initial load errors
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    apiFetch<{
      jobs: ExportJobItem[];
      confirmedCount: number;
      estimate: { estimatedExportMs: number };
    }>('/api/exports', token)
      .then((res) => {
        if (!active) return;
        setJobs(res.jobs);
        setConfirmedCount(res.confirmedCount);
        setEstimateMs(res.estimate.estimatedExportMs);
      })
      .catch(() => {
        // ignore initial load errors
      });
    return () => {
      active = false;
    };
  }, [token]);

  const triggerExport = async (format: ExportFormat) => {
    setError(null);
    setBusyFormat(format);
    setExportProgress({
      visible: true,
      percent: 25,
      statusText: 'انتخاب رکوردهای دارای رضایت...',
      state: 'running',
      stepIndex: 0,
    });

    try {
      await new Promise((r) => setTimeout(r, 80));
      setExportProgress({
        visible: true,
        percent: 65,
        statusText: `ساخت ${FORMAT_LABELS[format]}...`,
        state: 'running',
        stepIndex: 1,
      });

      const res = await apiFetch<{
        job: ExportJobItem;
        downloadUrl: string;
      }>('/api/exports', token, {
        method: 'POST',
        body: JSON.stringify({
          format,
          campaignId: selectedCampaignId === 'all' ? null : selectedCampaignId,
        }),
      });
      setLastDownloadUrl(res.downloadUrl);
      setExportProgress({
        visible: true,
        percent: 100,
        statusText: `${formatPersianNumber(res.job.record_count)} رکورد آماده دانلود`,
        state: 'completed',
        stepIndex: 4,
      });
      await loadJobs();

      // Trigger immediate browser download via signed short-lived link
      const a = document.createElement('a');
      a.href = res.downloadUrl;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تولید فایل خروجی');
      setExportProgress((prev) => ({
        ...prev,
        visible: true,
        statusText: 'خطا در تولید خروجی',
        state: 'error',
      }));
    } finally {
      setBusyFormat(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">مرکز خروجی اکسل، TXT و گزارش سریع CSV</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            تمامی خروجی‌های شماره فقط شامل شماره‌های دارای رضایت قطعی (<span className="font-mono text-emerald-700 dark:text-emerald-400">telegram_confirmed</span>) هستند.
          </p>
        </div>

        <div className="w-full sm:w-64">
          <label htmlFor="export-campaign" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            محدوده کمپین خروجی
          </label>
          <select
            id="export-campaign"
            value={selectedCampaignId}
            onChange={(e) => setSelectedCampaignId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">همه کمپین‌ها ({formatPersianNumber(confirmedCount)} شماره)</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({formatPersianNumber(c.confirmed_count)} تأییدشده)
              </option>
            ))}
          </select>
        </div>
      </div>

      {exportProgress.visible && (
        <StageProgressBar
          title="مراحل بررسی و تولید فایل خروجی"
          percent={exportProgress.percent}
          statusText={exportProgress.statusText}
          state={exportProgress.state}
          stages={exportStages}
        />
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {lastDownloadUrl && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>فایل خروجی با لینک موقت ۱۵ دقیقه‌ای آماده شد.</span>
          </div>
          <a
            href={lastDownloadUrl}
            className="font-medium text-emerald-800 dark:text-emerald-300 underline hover:text-emerald-950 dark:hover:text-emerald-100"
          >
            دانلود مجدد فایل
          </a>
        </div>
      )}

      {/* 4 Export Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">خروجی اکسل (XLSX)</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              یک کاربرگ با نام <span className="font-mono text-slate-800 dark:text-slate-200">Verified Numbers</span> و یک ستون <span className="font-mono text-slate-800 dark:text-slate-200">Phone Number</span> بدون اطلاعات پروفایل.
            </p>
          </div>
          <button
            type="button"
            onClick={() => triggerExport('xlsx')}
            disabled={busyFormat !== null}
            className="w-full py-2 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busyFormat === 'xlsx' ? 'در حال ساخت...' : 'دانلود اکسل XLSX'}</span>
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-700 dark:text-blue-400">
              <FileDown className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">گزارش سریع CSV</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              خلاصه آماری کمپین‌ها شامل تعداد تأییدشده و در انتظار رضایت با پشتیبانی کامل حروف فارسی در اکسل.
            </p>
          </div>
          <button
            type="button"
            onClick={() => triggerExport('report_csv')}
            disabled={busyFormat !== null}
            className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-200 text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busyFormat === 'report_csv' ? 'در حال ساخت...' : 'گزارش سریع CSV'}</span>
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300">
              <FileDown className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">خروجی CSV شماره‌ها</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              تک‌ستون استاندارد با سرستون <span className="font-mono text-slate-800 dark:text-slate-200">phone_e164</span> ویژه سیستم‌های CRM و کلودفلر.
            </p>
          </div>
          <button
            type="button"
            onClick={() => triggerExport('csv')}
            disabled={busyFormat !== null}
            className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-200 text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busyFormat === 'csv' ? 'در حال ساخت...' : 'دانلود CSV شماره‌ها'}</span>
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300">
              <FileText className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">خروجی متنی (TXT)</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              هر خط دقیقاً یک شماره تلفن با فرمت استاندارد E.164 (مثلاً <span className="font-mono text-slate-800 dark:text-slate-200">+98912...</span>).
            </p>
          </div>
          <button
            type="button"
            onClick={() => triggerExport('txt')}
            disabled={busyFormat !== null}
            className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-200 text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busyFormat === 'txt' ? 'در حال ساخت...' : 'دانلود فایل TXT'}</span>
          </button>
        </div>
      </div>

      {/* Recent Export Jobs History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">تاریخچه خروجی‌های تولیدشده</h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            زمان تخمینی تولید فایل: حدود {formatPersianNumber(estimateMs)} میلی‌ثانیه
          </span>
        </div>

        {jobs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            هنوز فایل خروجی تولید نشده است. یکی از دکمه‌های بالا را انتخاب کنید.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {FORMAT_LABELS[job.format] || job.format}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{job.campaign_name || 'همه کمپین‌ها'}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{formatPersianNumber(job.record_count)} رکورد</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{formatPersianDate(job.created_at)}</span>
                  </div>
                </div>

                <div className="text-xs font-medium">
                  {job.status === 'ready' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>آماده (اعتبار ۱۵ دقیقه‌ای)</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <Clock className="w-3.5 h-3.5" />
                      <span>منقضی‌شده</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
