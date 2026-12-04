'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  Eye,
  EyeOff,
  CheckCircle2,
  Clock,
  Trash2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  apiFetch,
  formatPersianDate,
  formatPersianNumber,
  type CampaignItem,
  type PhoneRecordItem,
  type PhoneVerificationStatus,
} from '@/lib/client-api';
import { StageProgressBar, type ProgressStageItem } from './StageProgressBar';

interface NumbersDirectorySectionProps {
  token: string;
  campaigns: CampaignItem[];
  onRefreshGlobal: () => Promise<void>;
}

const SOURCE_LABELS: Record<string, string> = {
  telegram_contact_share: 'اشتراک مخاطب ربات',
  range_builder: 'مولد بازه شماره',
  excel_import: 'ورودی اکسل / CSV',
};

export function NumbersDirectorySection({
  token,
  campaigns,
  onRefreshGlobal,
}: NumbersDirectorySectionProps) {
  const [rows, setRows] = useState<PhoneRecordItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PhoneVerificationStatus>('all');
  const [campaignFilter, setCampaignFilter] = useState('all');
  const [revealFull, setRevealFull] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Multi-stage D1 number integrity & consent check
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkProgress, setCheckProgress] = useState<{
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
  const [checkReport, setCheckReport] = useState<{
    totalScanned: number;
    validE164Count: number;
    invalidE164Count: number;
    duplicateCount: number;
    confirmedCount: number;
    notVerifiedCount: number;
  } | null>(null);

  const checkStages: ProgressStageItem[] = useMemo(() => {
    const labels = [
      '۱. فراخوانی از D1',
      '۲. بررسی استاندارد E.164',
      '۳. کنترل عدم تکرار',
      '۴. جمع‌بندی وضعیت رضایت',
    ];
    return labels.map((label, idx) => {
      if (checkProgress.state === 'error' && idx === checkProgress.stepIndex) {
        return { id: String(idx), label, status: 'error' };
      }
      if (checkProgress.state === 'completed' || idx < checkProgress.stepIndex) {
        return { id: String(idx), label, status: 'done' };
      }
      if (checkProgress.state === 'running' && idx === checkProgress.stepIndex) {
        return { id: String(idx), label, status: 'active' };
      }
      return { id: String(idx), label, status: 'pending' };
    });
  }, [checkProgress]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        search,
        status: statusFilter,
        campaignId: campaignFilter,
        reveal: revealFull ? '1' : '0',
        limit: '150',
      });
      const res = await apiFetch<{ rows: PhoneRecordItem[]; total: number }>(
        `/api/numbers?${qs.toString()}`,
        token
      );
      setRows(res.rows);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت لیست شماره‌ها');
    } finally {
      setLoading(false);
    }
  }, [token, search, statusFilter, campaignFilter, revealFull]);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({
      search,
      status: statusFilter,
      campaignId: campaignFilter,
      reveal: revealFull ? '1' : '0',
      limit: '150',
    });
    apiFetch<{ rows: PhoneRecordItem[]; total: number }>(
      `/api/numbers?${qs.toString()}`,
      token
    )
      .then((res) => {
        if (!active) return;
        setRows(res.rows);
        setTotal(res.total);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'خطا در دریافت لیست شماره‌ها');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, search, statusFilter, campaignFilter, revealFull]);

  const handleRunIntegrityCheck = async () => {
    setCheckBusy(true);
    setCheckReport(null);
    setError(null);
    setCheckProgress({
      visible: true,
      percent: 25,
      statusText: 'فراخوانی رکوردهای دیتابیس D1...',
      state: 'running',
      stepIndex: 0,
    });

    try {
      await new Promise((r) => setTimeout(r, 90));
      setCheckProgress({
        visible: true,
        percent: 50,
        statusText: 'اعتبارسنجی فرمت E.164...',
        state: 'running',
        stepIndex: 1,
      });

      await new Promise((r) => setTimeout(r, 90));
      setCheckProgress({
        visible: true,
        percent: 75,
        statusText: 'کنترل یکتایی و وضعیت رضایت...',
        state: 'running',
        stepIndex: 2,
      });

      const res = await apiFetch<{
        totalScanned: number;
        validE164Count: number;
        invalidE164Count: number;
        duplicateCount: number;
        confirmedCount: number;
        notVerifiedCount: number;
      }>('/api/numbers/check', token, {
        method: 'POST',
        body: JSON.stringify({ campaignId: campaignFilter }),
      });

      setCheckReport(res);
      setCheckProgress({
        visible: true,
        percent: 100,
        statusText: `${formatPersianNumber(res.totalScanned)} شماره بررسی شد`,
        state: 'completed',
        stepIndex: 4,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در بررسی سلامت شماره‌ها');
      setCheckProgress((prev) => ({
        ...prev,
        visible: true,
        statusText: 'خطا در بررسی',
        state: 'error',
      }));
    } finally {
      setCheckBusy(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    try {
      await apiFetch(`/api/numbers/${id}`, token, { method: 'DELETE' });
      await loadRecords();
      await onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در حذف رکورد');
    }
  };

  const visibleConfirmed = rows.filter((r) => r.status === 'telegram_confirmed').length;
  const visiblePercent = rows.length > 0 ? Math.round((visibleConfirmed / rows.length) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">بانک شماره‌ها و وضعیت رضایت</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            شماره‌ها به صورت پیش‌فرض ماسک‌شده نمایش داده می‌شوند. وضعیت{' '}
            <span className="font-mono text-amber-700 dark:text-amber-400">not_verified</span> فقط به معنای تکمیل‌نشدن ارسال رضایت است.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunIntegrityCheck}
            disabled={checkBusy}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 text-xs sm:text-sm font-medium text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{checkBusy ? 'در حال بررسی...' : 'بررسی مرحله‌ای شماره‌ها'}</span>
          </button>

          <button
            type="button"
            onClick={() => setRevealFull((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            {revealFull ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{revealFull ? 'مخفی‌سازی شماره‌ها' : 'نمایش کامل شماره‌ها'}</span>
          </button>
        </div>
      </div>

      {checkProgress.visible && (
        <div className="space-y-3">
          <StageProgressBar
            title="مراحل بررسی سلامت و وضعیت رضایت شماره‌ها در D1"
            percent={checkProgress.percent}
            statusText={checkProgress.statusText}
            state={checkProgress.state}
            stages={checkStages}
          />
          {checkReport && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
              <span>
                کل بررسی‌شده: <strong className="text-slate-900 dark:text-slate-100">{formatPersianNumber(checkReport.totalScanned)}</strong>
              </span>
              <span>
                استاندارد E.164 معتبر: <strong className="text-blue-700 dark:text-blue-400">{formatPersianNumber(checkReport.validE164Count)}</strong>
              </span>
              <span>
                تکراری: <strong className="text-slate-900 dark:text-slate-100">{formatPersianNumber(checkReport.duplicateCount)}</strong>
              </span>
              <span>
                تأییدشده در تلگرام: <strong className="text-emerald-700 dark:text-emerald-400">{formatPersianNumber(checkReport.confirmedCount)}</strong>
              </span>
              <span>
                در انتظار رضایت: <strong className="text-amber-700 dark:text-amber-400">{formatPersianNumber(checkReport.notVerifiedCount)}</strong>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Filters & Search Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
        {/* Segmented Status Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start shrink-0">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            همه
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('telegram_confirmed')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === 'telegram_confirmed'
                ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            تأییدشده در تلگرام
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('not_verified')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === 'not_verified'
                ? 'bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            در انتظار رضایت
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی شماره یا کمپین..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 pr-9 pl-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            aria-label="فیلتر بر اساس کمپین"
            value={campaignFilter}
            onChange={(e) => setCampaignFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">همه کمپین‌ها</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={loadRecords}
            aria-label="به‌روزرسانی جدول"
            className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0 flex items-center justify-center"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* High-Density Data Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            مجموع نتایج یافت‌شده: <strong className="text-slate-900 dark:text-slate-100">{formatPersianNumber(total)}</strong>
          </span>
          <div className="flex items-center gap-3 min-w-[200px]">
            <span className="whitespace-nowrap tabular-nums">
              نسبت تأیید رضایت در نمای فعلی: <strong className="text-emerald-700 dark:text-emerald-400">{formatPersianNumber(visiblePercent)}٪</strong>
            </span>
            <div
              role="progressbar"
              aria-label="نسبت تأیید رضایت شماره‌های نمایش‌داده‌شده"
              aria-valuenow={visiblePercent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="w-28 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden shrink-0"
            >
              <div
                className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all"
                style={{ width: `${visiblePercent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">شماره تلفن (E.164)</th>
                <th className="py-3 px-4">وضعیت رضایت</th>
                <th className="py-3 px-4">کمپین</th>
                <th className="py-3 px-4">منبع ثبت</th>
                <th className="py-3 px-4">زمان ثبت / رضایت</th>
                <th className="py-3 px-4 text-left">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6} className="py-3.5 px-4">
                      <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse w-full" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    هیچ رکوردی با فیلترهای انتخاب‌شده یافت نشد.
                  </td>
                </tr>
              ) : (
                rows.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      <span dir="ltr" className="inline-block">
                        {rec.phone_e164}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {rec.status === 'telegram_confirmed' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>تأییدشده در تلگرام</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                          <Clock className="w-4 h-4 shrink-0" />
                          <span>در انتظار رضایت (not_verified)</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-200 max-w-xs truncate">
                      {rec.campaign_name}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {SOURCE_LABELS[rec.source] || rec.source}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {formatPersianDate(rec.consent_at || rec.created_at)}
                    </td>
                    <td className="py-3 px-4 text-left whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDeleteRecord(rec.id)}
                        aria-label={`حذف شماره ${rec.masked_phone}`}
                        className="inline-flex items-center gap-1 text-xs text-red-700 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 px-2.5 py-1 rounded-md cursor-pointer transition-colors"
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
      </div>
    </div>
  );
}
