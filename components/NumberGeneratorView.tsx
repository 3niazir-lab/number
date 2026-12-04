'use client';

import React, { useMemo, useState } from 'react';
import {
  Hash,
  FileSpreadsheet,
  Download,
  FileText,
  FolderPlus,
  Copy,
  Check,
  Eye,
  EyeOff,
  Info,
} from 'lucide-react';
import type { Campaign } from '@/lib/domain/types';
import {
  generatePhoneRange,
  MAX_GENERATOR_BATCH,
  validateRangeInput,
  type GeneratedNumberFormat,
  type GeneratorOrder,
  type RangeGeneratorInput,
} from '@/lib/domain/generator';
import { maskPhoneE164 } from '@/lib/domain/phone';
import {
  apiFetch,
  formatPersianNumber,
  parseApiErrorResponse,
} from '@/lib/client/api';

interface NumberGeneratorViewProps {
  token: string;
  campaigns: Campaign[];
  onDataChanged: () => Promise<void>;
}

export default function NumberGeneratorView({
  token,
  campaigns,
  onDataChanged,
}: NumberGeneratorViewProps) {
  const [mode, setMode] = useState<'full_range' | 'prefix_range'>('full_range');
  const [startNumber, setStartNumber] = useState('09120000000');
  const [endNumber, setEndNumber] = useState('09120000049');
  const [prefix, setPrefix] = useState('0912');
  const [rangeStart, setRangeStart] = useState('1000000');
  const [rangeEnd, setRangeEnd] = useState('1000049');
  const [step, setStep] = useState('1');
  const [format, setFormat] = useState<GeneratedNumberFormat>('e164');
  const [order, setOrder] = useState<GeneratorOrder>('asc');

  const [generatedPreview, setGeneratedPreview] = useState<{
    formatted: string[];
    e164List: string[];
    totalCount: number;
  } | null>(null);
  const [previewSearch, setPreviewSearch] = useState('');
  const [maskPreview, setMaskPreview] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);

  const [selectedCampaignId, setSelectedCampaignId] = useState(
    campaigns[0]?.id ?? ''
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeCampaignId = selectedCampaignId || campaigns[0]?.id || '';

  const currentInput: RangeGeneratorInput = useMemo(
    () => ({
      mode,
      startNumber,
      endNumber,
      prefix,
      rangeStart,
      rangeEnd,
      step: Number(step) || 1,
      format,
      order,
    }),
    [mode, startNumber, endNumber, prefix, rangeStart, rangeEnd, step, format, order]
  );

  const liveValidation = useMemo(
    () => validateRangeInput(currentInput),
    [currentInput]
  );

  function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const res = generatePhoneRange(currentInput);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setGeneratedPreview({
      formatted: res.formatted,
      e164List: res.e164List,
      totalCount: res.totalCount,
    });
    setFeedback({
      type: 'success',
      text: `${formatPersianNumber(res.totalCount)} شماره با موفقیت تولید و آماده پیش‌نمایش و خروجی شد.`,
    });
  }

  async function handleExport(exportFormat: 'xlsx' | 'csv' | 'txt') {
    if (!liveValidation.ok) {
      setFeedback({ type: 'error', text: liveValidation.error });
      return;
    }
    setFeedback(null);
    setBusyAction(exportFormat);
    try {
      const res = await fetch('/api/generator', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'export',
          input: currentInput,
          exportFormat,
        }),
      });

      if (!res.ok) {
        const msg = await parseApiErrorResponse(
          res,
          'POST /api/generator (export)',
          token,
          'تولید فایل خروجی ناموفق بود.'
        );
        throw new Error(msg);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `generated-numbers.${exportFormat}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setFeedback({
        type: 'success',
        text: `فایل ${exportFormat.toUpperCase()} با ${formatPersianNumber(liveValidation.totalCount)} شماره دانلود شد.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در دانلود فایل.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleImportToCampaign() {
    if (!liveValidation.ok) {
      setFeedback({ type: 'error', text: liveValidation.error });
      return;
    }
    if (!activeCampaignId) {
      setFeedback({ type: 'error', text: 'لطفاً یک کمپین انتخاب کنید.' });
      return;
    }

    setFeedback(null);
    setBusyAction('import');
    try {
      const res = await apiFetch<{
        ok: boolean;
        totalGenerated: number;
        insertedCount: number;
        alreadyExistsCount: number;
      }>('/api/generator', token, {
        method: 'POST',
        body: JSON.stringify({
          action: 'import_campaign',
          input: currentInput,
          campaignId: activeCampaignId,
        }),
      });
      await onDataChanged();
      setFeedback({
        type: 'success',
        text: `${formatPersianNumber(res.insertedCount)} شماره جدید به کمپین اضافه شد (${formatPersianNumber(res.alreadyExistsCount)} تکراری نادیده گرفته شد). وضعیت همه این رکوردها «در انتظار تایید» است.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'افزودن به کمپین انجام نشد.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyPreview() {
    if (!generatedPreview) return;
    try {
      await navigator.clipboard.writeText(generatedPreview.formatted.join('\n'));
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'کپی شماره‌ها انجام نشد.' });
    }
  }

  const filteredPreview = useMemo(() => {
    if (!generatedPreview) return [];
    const q = previewSearch.trim();
    const list = generatedPreview.formatted.map((val, idx) => ({
      index: idx + 1,
      formatted: val,
      e164: generatedPreview.e164List[idx],
    }));
    if (!q) return list.slice(0, 150);
    return list.filter((item) => item.formatted.includes(q) || item.e164.includes(q)).slice(0, 150);
  }, [generatedPreview, previewSearch]);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-sm border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Generator Configuration Form */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              ماژول تولید رنج شماره تلفن (از شماره تا شماره)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              تولید رنج شماره‌های استاندارد با پشتیبانی از اعداد فارسی، گام دلخواه و خروجی اکسل، CSV و TXT (تا سقف {formatPersianNumber(MAX_GENERATOR_BATCH)} شماره در هر مرحله)
            </p>
          </div>

          <div
            role="group"
            aria-label="حالت تولید شماره"
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setMode('full_range')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'full_range'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              شماره شروع تا پایان
            </button>
            <button
              type="button"
              onClick={() => setMode('prefix_range')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'prefix_range'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              سرشماره + بازه عددی
            </button>
          </div>
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          {mode === 'full_range' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="gen-start-number"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  از شماره (شماره شروع)
                </label>
                <input
                  id="gen-start-number"
                  type="text"
                  dir="ltr"
                  value={startNumber}
                  onChange={(e) => setStartNumber(e.target.value)}
                  placeholder="09120000000"
                  className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="gen-end-number"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  تا شماره (شماره پایان)
                </label>
                <input
                  id="gen-end-number"
                  type="text"
                  dir="ltr"
                  value={endNumber}
                  onChange={(e) => setEndNumber(e.target.value)}
                  placeholder="09120000099"
                  className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  required
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="gen-prefix"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  سرشماره (مثلاً 0912)
                </label>
                <input
                  id="gen-prefix"
                  type="text"
                  dir="ltr"
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value)}
                  placeholder="0912"
                  className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="gen-range-start"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  از بازه عددی
                </label>
                <input
                  id="gen-range-start"
                  type="text"
                  dir="ltr"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  placeholder="1000000"
                  className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="gen-range-end"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  تا بازه عددی
                </label>
                <input
                  id="gen-range-end"
                  type="text"
                  dir="ltr"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  placeholder="1000099"
                  className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  required
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            <div>
              <label
                htmlFor="gen-step"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                گام افزایش
              </label>
              <input
                id="gen-step"
                type="number"
                min={1}
                max={1000000}
                dir="ltr"
                value={step}
                onChange={(e) => setStep(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="gen-format"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                فرمت خروجی
              </label>
              <select
                id="gen-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as GeneratedNumberFormat)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="e164">بین‌المللی E.164 (+98912...)</option>
                <option value="local_zero">محلی با صفر (0912...)</option>
                <option value="digits_only">عددی بدون علامت (98912...)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="gen-order"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                ترتیب شماره‌ها
              </label>
              <select
                id="gen-order"
                value={order}
                onChange={(e) => setOrder(e.target.value as GeneratorOrder)}
                className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="asc">متوالی صعودی</option>
                <option value="desc">متوالی نزولی</option>
                <option value="shuffle">ترتیب تصادفی (Shuffle)</option>
              </select>
            </div>

            <div>
              <button
                type="submit"
                className="w-full h-10 px-4 bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Hash className="w-4 h-4" />
                <span>تولید و پیش‌نمایش</span>
              </button>
            </div>
          </div>
        </form>

        {/* Live Calculation + Direct Export Bar */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {liveValidation.ok ? (
              <span>
                تعداد کل شماره‌های این بازه:{' '}
                <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatPersianNumber(liveValidation.totalCount)} شماره
                </strong>
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400">
                {liveValidation.error}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!liveValidation.ok || busyAction !== null}
              onClick={() => handleExport('xlsx')}
              className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>خروجی اکسل (XLSX)</span>
            </button>
            <button
              type="button"
              disabled={!liveValidation.ok || busyAction !== null}
              onClick={() => handleExport('csv')}
              className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>خروجی CSV</span>
            </button>
            <button
              type="button"
              disabled={!liveValidation.ok || busyAction !== null}
              onClick={() => handleExport('txt')}
              className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
              <span>خروجی TXT</span>
            </button>
          </div>
        </div>

        {/* Optional Import into Campaign as not_verified */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Info className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              ثبت در دیتابیس کمپین فقط با وضعیت «در انتظار تایید» انجام می‌شود و جایگزین تایید رضایت‌محور کاربر در تلگرام نیست.
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="انتخاب کمپین برای افزودن شماره‌های تولیدشده"
              value={activeCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!liveValidation.ok || !activeCampaignId || busyAction !== null}
              onClick={handleImportToCampaign}
              className="h-9 px-3 text-xs font-medium bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 text-white dark:text-slate-900 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>افزودن به کمپین</span>
            </button>
          </div>
        </div>
      </section>

      {/* Preview Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              پیش‌نمایش شماره‌های تولیدشده
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {generatedPreview
                ? `نمایش حداکثر ۱۵۰ ردیف اول از ${formatPersianNumber(generatedPreview.totalCount)} شماره`
                : 'پس از کلیک روی «تولید و پیش‌نمایش»، شماره‌ها در اینجا نمایش داده می‌شوند.'}
            </p>
          </div>

          {generatedPreview && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                aria-label="جستجو در پیش‌نمایش"
                value={previewSearch}
                onChange={(e) => setPreviewSearch(e.target.value)}
                placeholder="جستجو..."
                className="h-9 px-3 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
              />
              <button
                type="button"
                onClick={() => setMaskPreview((prev) => !prev)}
                className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {maskPreview ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{maskPreview ? 'نمایش کامل' : 'ماسک'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyPreview}
                className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedAll ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedAll ? 'کپی شد' : 'کپی همه'}</span>
              </button>
            </div>
          )}
        </div>

        {generatedPreview && (
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                <tr>
                  <th className="py-2.5 px-4 font-medium w-20">ردیف</th>
                  <th className="py-2.5 px-4 font-medium">فرمت خروجی</th>
                  <th className="py-2.5 px-4 font-medium">استاندارد E.164</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPreview.map((row) => (
                  <tr key={row.index} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatPersianNumber(row.index)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
                      {maskPreview ? maskPhoneE164(row.e164) : row.formatted}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400" dir="ltr">
                      {maskPreview ? maskPhoneE164(row.e164) : row.e164}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
