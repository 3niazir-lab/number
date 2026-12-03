'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Search,
  Eye,
  EyeOff,
  Trash2,
  CheckCircle2,
  Clock,
  Info,
  Download,
} from 'lucide-react';
import type { Campaign, PhoneVerificationStatus } from '@/lib/domain/types';
import {
  apiFetch,
  downloadAuthenticatedFile,
  formatPersianDate,
  formatPersianNumber,
} from '@/lib/client/api';

interface NumberListRow {
  id: string;
  phone_display: string;
  phone_masked: string;
  campaign_id: string;
  campaign_name?: string;
  campaign_code?: string;
  status: PhoneVerificationStatus;
  consent_at: string | null;
  source: string;
  created_at: string;
}

interface NumbersImportViewProps {
  token: string;
  campaigns: Campaign[];
  onDataChanged: () => Promise<void>;
}

function sourceLabel(source: string): string {
  if (source === 'telegram_contact_share') return 'اشتراک تماس تلگرام';
  if (source === 'excel_import') return 'ورودی اکسل';
  if (source === 'range_generator') return 'تولید رنج شماره';
  return 'ورودی CSV';
}

export default function NumbersImportView({
  token,
  campaigns,
  onDataChanged,
}: NumbersImportViewProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState(
    campaigns[0]?.id ?? ''
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    totalRows: number;
    insertedCount: number;
    duplicateCount: number;
    invalidCount: number;
  } | null>(null);

  const [rows, setRows] = useState<NumberListRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PhoneVerificationStatus>('all');
  const [campaignFilter, setCampaignFilter] = useState('all');
  const [revealNumbers, setRevealNumbers] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeCampaignId = selectedCampaignId || campaigns[0]?.id || '';

  const loadNumbers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        search,
        status: statusFilter,
        campaignId: campaignFilter,
        reveal: revealNumbers ? '1' : '0',
        limit: '100',
      });
      const res = await apiFetch<{ total: number; items: NumberListRow[] }>(
        `/api/numbers?${qs.toString()}`,
        token
      );
      setRows(res.items);
      setTotal(res.total);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در بارگذاری شماره‌ها.',
      });
    } finally {
      setLoading(false);
    }
  }, [token, search, statusFilter, campaignFilter, revealNumbers]);

  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams({
      search,
      status: statusFilter,
      campaignId: campaignFilter,
      reveal: revealNumbers ? '1' : '0',
      limit: '100',
    });
    apiFetch<{ total: number; items: NumberListRow[] }>(
      `/api/numbers?${qs.toString()}`,
      token,
      { signal: controller.signal }
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setRows(res.items);
        setTotal(res.total);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'خطا در بارگذاری شماره‌ها.',
        });
        setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [token, search, statusFilter, campaignFilter, revealNumbers]);

  async function handleImportSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setImportSummary(null);

    if (!activeCampaignId) {
      setFeedback({ type: 'error', text: 'لطفاً یک کمپین انتخاب کنید.' });
      return;
    }
    if (!selectedFile) {
      setFeedback({ type: 'error', text: 'فایل اکسل یا CSV را انتخاب کنید.' });
      return;
    }

    setImporting(true);
    try {
      const fd = new FormData();
      fd.append('campaignId', activeCampaignId);
      fd.append('file', selectedFile);

      const res = await apiFetch<{
        ok: boolean;
        totalRows: number;
        insertedCount: number;
        duplicateCount: number;
        invalidCount: number;
      }>('/api/import', token, {
        method: 'POST',
        body: fd,
      });

      setImportSummary({
        totalRows: res.totalRows,
        insertedCount: res.insertedCount,
        duplicateCount: res.duplicateCount,
        invalidCount: res.invalidCount,
      });
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setFeedback({
        type: 'success',
        text: `${formatPersianNumber(res.insertedCount)} شماره جدید با وضعیت «در انتظار تایید» ثبت شد.`,
      });
      await Promise.all([loadNumbers(), onDataChanged()]);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ورودی فایل ناموفق بود.',
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleDeleteNumber(row: NumberListRow) {
    setFeedback(null);
    try {
      await apiFetch(`/api/numbers/${row.id}`, token, { method: 'DELETE' });
      setFeedback({
        type: 'success',
        text: 'شماره با موفقیت از دیتابیس حذف شد (لغو رضایت).',
      });
      await Promise.all([loadNumbers(), onDataChanged()]);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حذف شماره انجام نشد.',
      });
    }
  }

  async function handleDownloadTemplate(format: 'xlsx' | 'csv') {
    try {
      await downloadAuthenticatedFile(
        `/api/import?template=${format}`,
        token,
        `customer-import-template.${format}`
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'دانلود فایل نمونه ناموفق بود.',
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

      {/* Excel / CSV Import Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              ورودی اکسل (XLSX) و CSV فهرست مشتریان
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              شماره‌های واردشده پس از استانداردسازی E.164 و حذف موارد تکراری با وضعیت{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">not_verified</span> ذخیره می‌شوند تا مشتری شخصاً در ربات تلگرام تایید کند.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleDownloadTemplate('xlsx')}
              className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>نمونه اکسل</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadTemplate('csv')}
              className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>نمونه CSV</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleImportSubmit}
          className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-4">
            <label
              htmlFor="import-campaign"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              کمپین مقصد
            </label>
            <select
              id="import-campaign"
              value={activeCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="import-file"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              فایل اکسل (.xlsx) یا CSV
            </label>
            <input
              ref={fileInputRef}
              id="import-file"
              type="file"
              accept=".xlsx,.csv,.txt"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="w-full h-10 px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg file:ml-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-200 dark:hover:file:bg-slate-700"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={importing || campaigns.length === 0}
              className="w-full h-10 px-4 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{importing ? 'در حال پردازش...' : 'بارگذاری و یکتاسازی'}</span>
            </button>
          </div>
        </form>

        {importSummary && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            <span>کل ردیف‌ها: {formatPersianNumber(importSummary.totalRows)}</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
              ثبت جدید (not_verified): {formatPersianNumber(importSummary.insertedCount)}
            </span>
            <span>تکراری: {formatPersianNumber(importSummary.duplicateCount)}</span>
            <span>نامعتبر: {formatPersianNumber(importSummary.invalidCount)}</span>
          </div>
        )}

        <div className="mt-5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <Info className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
          <p>
            شماره‌های واردشده از اکسل و تولیدشده در ماژول رنج شماره همگی تا پیش از اشتراک‌گذاری تماس توسط خود کاربر در ربات تلگرام با وضعیت «در انتظار تایید» باقی می‌مانند و در خروجی شماره‌های تاییدشده قرار نمی‌گیرند.
          </p>
        </div>
      </section>

      {/* Filter & Table Section */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                فهرست شماره‌ها ({formatPersianNumber(total)})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                بدون ذخیره نام کاربری، شناسه عددی تلگرام یا عکس پروفایل
              </p>
            </div>

            <button
              type="button"
              onClick={() => setRevealNumbers((prev) => !prev)}
              className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
            >
              {revealNumbers ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>مخفی‌سازی شماره‌ها</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>نمایش کامل شماره‌ها</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row gap-3 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="جستجوی شماره تلفن"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="جستجوی سرشماره یا ارقام (مثلاً 912)..."
                  className="w-full h-10 pr-9 pl-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <select
                aria-label="فیلتر بر اساس کمپین"
                value={campaignFilter}
                onChange={(e) => setCampaignFilter(e.target.value)}
                className="h-10 sm:w-56 px-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="all">همه کمپین‌ها</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div
              role="group"
              aria-label="فیلتر وضعیت تایید"
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start lg:self-auto"
            >
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === 'all'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                همه
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('telegram_confirmed')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === 'telegram_confirmed'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                تایید شده
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('not_verified')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === 'not_verified'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                در انتظار تایید
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4 font-medium">شماره E.164</th>
                <th className="py-3 px-4 font-medium">وضعیت</th>
                <th className="py-3 px-4 font-medium">کمپین</th>
                <th className="py-3 px-4 font-medium">منبع</th>
                <th className="py-3 px-4 font-medium">زمان رضایت / ثبت</th>
                <th className="py-3 px-4 font-medium text-left">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6} className="py-3.5 px-4">
                      <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                    <FileSpreadsheet className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                    رکوردی با این فیلتر یافت نشد.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
                      {row.phone_display}
                    </td>
                    <td className="py-3 px-4">
                      {row.status === 'telegram_confirmed' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>تایید شده (telegram_confirmed)</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" />
                          <span>در انتظار تایید (not_verified)</span>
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
                    <td className="py-3 px-4 text-left">
                      <button
                        type="button"
                        onClick={() => handleDeleteNumber(row)}
                        aria-label={`حذف شماره ${row.phone_masked}`}
                        className="h-8 px-2.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
