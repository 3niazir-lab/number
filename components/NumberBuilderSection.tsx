'use client';

import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Hash,
  Upload,
  CheckCircle2,
  AlertCircle,
  Download,
  ShieldCheck,
} from 'lucide-react';
import {
  apiFetch,
  formatPersianNumber,
  type CampaignItem,
} from '@/lib/client-api';
import { generatePhoneRange } from '@/lib/phone';
import { buildXlsxExport } from '@/lib/export-formats';
import { StageProgressBar, type ProgressStageItem } from './StageProgressBar';

interface NumberBuilderSectionProps {
  token: string;
  campaigns: CampaignItem[];
  onRefresh: () => Promise<void>;
}

interface ProgressTrackerState {
  visible: boolean;
  percent: number;
  statusText: string;
  state: 'idle' | 'running' | 'completed' | 'error';
  stepIndex: number;
}

export function NumberBuilderSection({
  token,
  campaigns,
  onRefresh,
}: NumberBuilderSectionProps) {
  const defaultCampaignId = campaigns[0]?.id || '';
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(defaultCampaignId);

  // Range Builder state
  const [prefix, setPrefix] = useState('0912');
  const [startNumber, setStartNumber] = useState('1000001');
  const [endNumber, setEndNumber] = useState('1000050');
  const [rangeBusy, setRangeBusy] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [rangeResult, setRangeResult] = useState<{
    insertedCount: number;
    duplicateSkippedCount: number;
    totalSubmitted: number;
  } | null>(null);
  const [rangeProgress, setRangeProgress] = useState<ProgressTrackerState>({
    visible: false,
    percent: 0,
    statusText: '',
    state: 'idle',
    stepIndex: 0,
  });

  // Excel Import state
  const [file, setFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{
    validCount: number;
    duplicateInFile: number;
    invalidRows: number;
    totalRowsScanned: number;
    sample: string[];
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{
    insertedCount: number;
    duplicateSkippedCount: number;
    duplicateInFile: number;
    invalidRows: number;
  } | null>(null);
  const [importProgress, setImportProgress] = useState<ProgressTrackerState>({
    visible: false,
    percent: 0,
    statusText: '',
    state: 'idle',
    stepIndex: 0,
  });

  const activeCampaignId = useMemo(() => {
    if (selectedCampaignId && campaigns.some((c) => c.id === selectedCampaignId)) {
      return selectedCampaignId;
    }
    return campaigns[0]?.id || '';
  }, [selectedCampaignId, campaigns]);

  // Live instant client-side preview of the prefix + range
  const liveRangePreview = useMemo(() => {
    return generatePhoneRange({
      prefix,
      startNumber,
      endNumber,
      maxLimit: 10000,
    });
  }, [prefix, startNumber, endNumber]);

  const rangeStages: ProgressStageItem[] = useMemo(() => {
    const labels = [
      '۱. بررسی سرشماره و بازه',
      '۲. نرمال‌سازی E.164',
      '۳. حذف تکراری‌ها',
      '۴. ثبت در دیتابیس D1',
    ];
    return labels.map((label, idx) => {
      if (rangeProgress.state === 'error' && idx === rangeProgress.stepIndex) {
        return { id: String(idx), label, status: 'error' };
      }
      if (rangeProgress.state === 'completed' || idx < rangeProgress.stepIndex) {
        return { id: String(idx), label, status: 'done' };
      }
      if (rangeProgress.state === 'running' && idx === rangeProgress.stepIndex) {
        return { id: String(idx), label, status: 'active' };
      }
      return { id: String(idx), label, status: 'pending' };
    });
  }, [rangeProgress]);

  const importStages: ProgressStageItem[] = useMemo(() => {
    const labels = [
      '۱. خواندن فایل اکسل',
      '۲. بررسی فرمت E.164',
      '۳. حذف ردیف‌های تکراری',
      '۴. ثبت در دیتابیس D1',
    ];
    return labels.map((label, idx) => {
      if (importProgress.state === 'error' && idx === importProgress.stepIndex) {
        return { id: String(idx), label, status: 'error' };
      }
      if (importProgress.state === 'completed' || idx < importProgress.stepIndex) {
        return { id: String(idx), label, status: 'done' };
      }
      if (importProgress.state === 'running' && idx === importProgress.stepIndex) {
        return { id: String(idx), label, status: 'active' };
      }
      return { id: String(idx), label, status: 'pending' };
    });
  }, [importProgress]);

  const handleSaveRange = async (e: React.FormEvent) => {
    e.preventDefault();
    setRangeError(null);
    setRangeResult(null);

    if (!activeCampaignId) {
      setRangeError('ابتدا یک کمپین فعال ایجاد یا انتخاب کنید.');
      return;
    }
    if (!liveRangePreview.ok) {
      setRangeError(liveRangePreview.error || 'بازه شماره نامعتبر است.');
      return;
    }

    setRangeBusy(true);
    setRangeProgress({
      visible: true,
      percent: 25,
      statusText: 'در حال اعتبارسنجی سرشماره...',
      state: 'running',
      stepIndex: 0,
    });

    try {
      await new Promise((r) => setTimeout(r, 90));
      setRangeProgress({
        visible: true,
        percent: 55,
        statusText: `نرمال‌سازی ${formatPersianNumber(liveRangePreview.totalCount)} شماره`,
        state: 'running',
        stepIndex: 1,
      });

      await new Promise((r) => setTimeout(r, 90));
      setRangeProgress({
        visible: true,
        percent: 80,
        statusText: 'بررسی عدم تکرار و ارسال به D1...',
        state: 'running',
        stepIndex: 3,
      });

      const res = await apiFetch<{
        insertedCount: number;
        duplicateSkippedCount: number;
        totalSubmitted: number;
      }>('/api/numbers/range', token, {
        method: 'POST',
        body: JSON.stringify({
          campaignId: activeCampaignId,
          prefix,
          startNumber,
          endNumber,
        }),
      });
      setRangeResult(res);
      setRangeProgress({
        visible: true,
        percent: 100,
        statusText: `${formatPersianNumber(res.insertedCount)} شماره جدید ثبت شد`,
        state: 'completed',
        stepIndex: 4,
      });
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در ذخیره بازه شماره‌ها';
      setRangeError(msg);
      setRangeProgress((prev) => ({
        ...prev,
        visible: true,
        statusText: 'خطا در بررسی یا ثبت بازه',
        state: 'error',
      }));
    } finally {
      setRangeBusy(false);
    }
  };

  const handleFilePick = async (picked: File | null) => {
    setFile(picked);
    setImportPreview(null);
    setImportResult(null);
    setImportError(null);
    if (!picked) {
      setImportProgress({
        visible: false,
        percent: 0,
        statusText: '',
        state: 'idle',
        stepIndex: 0,
      });
      return;
    }

    const formData = new FormData();
    formData.append('file', picked);
    formData.append('previewOnly', '1');

    setImportBusy(true);
    setImportProgress({
      visible: true,
      percent: 30,
      statusText: 'در حال خواندن فایل اکسل...',
      state: 'running',
      stepIndex: 0,
    });

    try {
      const res = await apiFetch<{
        validCount: number;
        duplicateInFile: number;
        invalidRows: number;
        totalRowsScanned: number;
        sample: string[];
      }>('/api/numbers/import', token, {
        method: 'POST',
        body: formData,
      });
      setImportPreview(res);
      setImportProgress({
        visible: true,
        percent: 70,
        statusText: `${formatPersianNumber(res.validCount)} شماره معتبر آماده ثبت`,
        state: 'running',
        stepIndex: 3,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'خطا در خواندن فایل اکسل');
      setImportProgress({
        visible: true,
        percent: 35,
        statusText: 'خطا در بررسی ساختار فایل',
        state: 'error',
        stepIndex: 1,
      });
    } finally {
      setImportBusy(false);
    }
  };

  const handleCommitImport = async () => {
    if (!file || !activeCampaignId) {
      setImportError('فایل و کمپین مقصد باید مشخص باشند.');
      return;
    }
    setImportError(null);
    setImportBusy(true);
    setImportProgress({
      visible: true,
      percent: 85,
      statusText: 'در حال درج شماره‌های بررسی‌شده در D1...',
      state: 'running',
      stepIndex: 3,
    });

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('campaignId', activeCampaignId);

      const res = await apiFetch<{
        insertedCount: number;
        duplicateSkippedCount: number;
        duplicateInFile: number;
        invalidRows: number;
      }>('/api/numbers/import', token, {
        method: 'POST',
        body: formData,
      });
      setImportResult(res);
      setImportProgress({
        visible: true,
        percent: 100,
        statusText: `${formatPersianNumber(res.insertedCount)} شماره در D1 ذخیره شد`,
        state: 'completed',
        stepIndex: 4,
      });
      await onRefresh();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'خطا در ثبت فایل اکسل');
      setImportProgress((prev) => ({
        ...prev,
        visible: true,
        statusText: 'خطا در ثبت نهایی',
        state: 'error',
        stepIndex: 3,
      }));
    } finally {
      setImportBusy(false);
    }
  };

  const handleDownloadSampleXlsx = () => {
    const sampleBytes = buildXlsxExport([
      '+989121112233',
      '+989352223344',
      '+989193334455',
    ]);
    const copy = new Uint8Array(sampleBytes.byteLength);
    copy.set(sampleBytes);
    const blob = new Blob([copy.buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample-import-template.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Target Campaign Selector & Compliance Notice */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <span>ثبت هدفمند در کمپین به عنوان «در انتظار رضایت (not_verified)»</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            شماره‌های ساخته‌شده از سرشماره یا واردشده از اکسل به صورت یکتا در دیتابیس D1 ذخیره می‌شوند و تنها پس از ارسال رضایت در ربات تلگرام تأیید می‌گردند.
          </p>
        </div>

        <div className="w-full lg:w-72 shrink-0">
          <label htmlFor="builder-campaign" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            کمپین مقصد
          </label>
          <select
            id="builder-campaign"
            value={activeCampaignId}
            onChange={(e) => setSelectedCampaignId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {campaigns.length === 0 ? (
              <option value="">کمپینی وجود ندارد</option>
            ) : (
              campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Two Primary Workspaces: Prefix-Range Builder + Excel Import */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* 1. Phone Range Builder */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/80 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
                <Hash className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  ساخت شماره تلفن از سرشماره تا شماره پایان
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  نرمال‌سازی خودکار به فرمت E.164 و حذف موارد تکراری پیش از درج در D1
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveRange} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label htmlFor="range-prefix" className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1 whitespace-nowrap">
                    سرشماره (0912 / +98912)
                  </label>
                  <input
                    id="range-prefix"
                    type="text"
                    dir="ltr"
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value)}
                    placeholder="0912"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="range-start" className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1 whitespace-nowrap">
                    از شماره (شروع بازه)
                  </label>
                  <input
                    id="range-start"
                    type="text"
                    dir="ltr"
                    value={startNumber}
                    onChange={(e) => setStartNumber(e.target.value)}
                    placeholder="1000001"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="range-end" className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1 whitespace-nowrap">
                    تا شماره (پایان بازه)
                  </label>
                  <input
                    id="range-end"
                    type="text"
                    dir="ltr"
                    value={endNumber}
                    onChange={(e) => setEndNumber(e.target.value)}
                    placeholder="1000050"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    required
                  />
                </div>
              </div>

              {/* Live Preview Box */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2">
                {liveRangePreview.ok ? (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">پیش‌نمایش بازه محاسبه‌شده:</span>
                      <span className="font-semibold text-blue-800 dark:text-blue-400 tabular-nums">
                        {formatPersianNumber(liveRangePreview.totalCount)} شماره معتبر E.164
                      </span>
                    </div>
                    <div dir="ltr" className="text-xs font-mono text-slate-700 dark:text-slate-200 flex flex-wrap gap-2">
                      <span>{liveRangePreview.numbers[0]}</span>
                      {liveRangePreview.numbers.length > 2 && <span>...</span>}
                      {liveRangePreview.numbers.length > 1 && (
                        <span>{liveRangePreview.numbers[liveRangePreview.numbers.length - 1]}</span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{liveRangePreview.error}</span>
                  </div>
                )}
              </div>

              {rangeProgress.visible && (
                <StageProgressBar
                  title="مراحل بررسی و ثبت بازه شماره‌ها"
                  percent={rangeProgress.percent}
                  statusText={rangeProgress.statusText}
                  state={rangeProgress.state}
                  stages={rangeStages}
                />
              )}

              {rangeError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
                >
                  {rangeError}
                </div>
              )}

              {rangeResult && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>بازه شماره‌ها در دیتابیس D1 ثبت شد</span>
                  </div>
                  <div className="tabular-nums">
                    درج‌شده: {formatPersianNumber(rangeResult.insertedCount)} · تکراری نادیده‌گرفته‌شده:{' '}
                    {formatPersianNumber(rangeResult.duplicateSkippedCount)}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={rangeBusy || !liveRangePreview.ok || !activeCampaignId}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-700 dark:bg-blue-600 hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {rangeBusy
                  ? 'در حال درج در دیتابیس...'
                  : `تولید و ذخیره ${liveRangePreview.ok ? formatPersianNumber(liveRangePreview.totalCount) : ''} شماره (در انتظار رضایت)`}
              </button>
            </form>
          </div>
        </section>

        {/* 2. Excel / CSV Importer */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    ورودی اکسل (XLSX) و CSV
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    پشتیبانی از فایل‌های اکسل واقعی، ارقام فارسی/انگلیسی و حذف ردیف‌های تکراری
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDownloadSampleXlsx}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>نمونه اکسل</span>
              </button>
            </div>

            <label
              htmlFor="excel-upload-input"
              className="block rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50 dark:bg-slate-800/50 hover:bg-blue-50/30 dark:hover:bg-blue-950/30 transition-colors p-6 text-center cursor-pointer"
            >
              <Upload className="w-7 h-7 text-slate-400 dark:text-slate-500 mx-auto mb-2" />
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {file ? file.name : 'فایل اکسل (.xlsx)، CSV یا TXT را انتخاب کنید'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                حداکثر حجم مجاز: ۱۰ مگابایت · فقط ستون شماره‌ها استخراج می‌شود
              </div>
              <input
                id="excel-upload-input"
                type="file"
                accept=".xlsx,.csv,.txt"
                onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                className="sr-only"
              />
            </label>

            {importProgress.visible && (
              <StageProgressBar
                title="مراحل بررسی و ورود فایل اکسل"
                percent={importProgress.percent}
                statusText={importProgress.statusText}
                state={importProgress.state}
                stages={importStages}
              />
            )}

            {importPreview && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 dark:text-slate-200 tabular-nums">
                  <span>
                    شماره معتبر: <strong className="text-emerald-700 dark:text-emerald-400">{formatPersianNumber(importPreview.validCount)}</strong>
                  </span>
                  <span>
                    تکراری در فایل: <strong>{formatPersianNumber(importPreview.duplicateInFile)}</strong>
                  </span>
                  <span>
                    نامعتبر: <strong className="text-amber-700 dark:text-amber-400">{formatPersianNumber(importPreview.invalidRows)}</strong>
                  </span>
                </div>
                <div dir="ltr" className="font-mono text-slate-600 dark:text-slate-300 flex flex-wrap gap-2 pt-1">
                  {importPreview.sample.slice(0, 4).map((num) => (
                    <span key={num} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded">
                      {num}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {importError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
              >
                {importError}
              </div>
            )}

            {importResult && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span>فایل اکسل با موفقیت وارد دیتابیس D1 شد</span>
                </div>
                <div className="tabular-nums">
                  درج جدید: {formatPersianNumber(importResult.insertedCount)} · تکراری دیتابیس:{' '}
                  {formatPersianNumber(importResult.duplicateSkippedCount)}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCommitImport}
            disabled={importBusy || !importPreview || !activeCampaignId}
            className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 text-white dark:text-slate-900 text-sm font-medium transition-colors cursor-pointer"
          >
            {importBusy
              ? 'در حال پردازش فایل...'
              : 'تأیید و ثبت شماره‌های فایل اکسل در D1'}
          </button>
        </section>
      </div>
    </div>
  );
}
