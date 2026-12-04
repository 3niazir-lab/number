'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  Trash2,
  Download,
  Copy,
  Check,
  Search,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  Database,
} from 'lucide-react';
import type {
  ErrorLogLevel,
  ErrorLogRecord,
  ErrorLogSource,
  SystemDiagnostics,
} from '@/lib/domain/types';
import {
  apiFetch,
  formatPersianDate,
  formatPersianNumber,
} from '@/lib/client/api';
import {
  clearClientErrorLogs,
  getClientErrorLogs,
  subscribeClientErrorLogs,
} from '@/lib/client/error-logger';

interface ErrorLogsViewProps {
  token: string;
}

const SOURCE_LABELS: Record<ErrorLogSource, string> = {
  server_api: 'سرور / API',
  webhook: 'وب‌هوک تلگرام',
  database: 'دیتابیس D1',
  telegram_api: 'تلگرام API',
  client: 'مرورگر / کلاینت',
};

export default function ErrorLogsView({ token }: ErrorLogsViewProps) {
  const [serverLogs, setServerLogs] = useState<ErrorLogRecord[]>([]);
  const [clientLogs, setClientLogs] = useState<ErrorLogRecord[]>([]);
  const [diagnostics, setDiagnostics] = useState<SystemDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);

  const [levelFilter, setLevelFilter] = useState<'all' | ErrorLogLevel>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | ErrorLogSource>('all');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setClientLogs(getClientErrorLogs());
    try {
      const res = await apiFetch<{
        logs: ErrorLogRecord[];
        diagnostics: SystemDiagnostics;
      }>('/api/logs?limit=150', token);
      setServerLogs(res.logs);
      setDiagnostics(res.diagnostics);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در دریافت لاگ‌های سرور.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    apiFetch<{
      logs: ErrorLogRecord[];
      diagnostics: SystemDiagnostics;
    }>('/api/logs?limit=150', token)
      .then((res) => {
        if (!active) return;
        setServerLogs(res.logs);
        setDiagnostics(res.diagnostics);
        setClientLogs(getClientErrorLogs());
      })
      .catch((err) => {
        if (!active) return;
        setClientLogs(getClientErrorLogs());
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'خطا در دریافت لاگ‌های سرور.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = subscribeClientErrorLogs(() => {
      setClientLogs(getClientErrorLogs());
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [token]);

  const combinedLogs = useMemo(() => {
    const merged = [...serverLogs, ...clientLogs];
    merged.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    const q = search.trim().toLowerCase();
    return merged.filter((item) => {
      if (levelFilter !== 'all' && item.level !== levelFilter) return false;
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (q) {
        const hay = `${item.message} ${item.route ?? ''} ${item.details ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [serverLogs, clientLogs, levelFilter, sourceFilter, search]);

  async function handleClearAll() {
    setClearing(true);
    setFeedback(null);
    clearClientErrorLogs();
    setClientLogs([]);
    try {
      await apiFetch('/api/logs', token, { method: 'DELETE' });
      setServerLogs([]);
      await loadLogs();
      setFeedback({
        type: 'success',
        text: 'تمامی لاگ‌های خطا با موفقیت پاک‌سازی شدند.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'پاک‌سازی لاگ‌های سرور ناموفق بود.',
      });
    } finally {
      setClearing(false);
    }
  }

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleCopyEntry(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'کپی متن انجام نشد.' });
    }
  }

  function handleDownloadJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      diagnostics,
      logs: combinedLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json; charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `app-error-logs-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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

      {/* System Diagnostics Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                وضعیت سلامت سرویس‌ها و اتصال کلودفلر
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                بررسی زنده دیتابیس D1، متغیرهای محرمانه ربات تلگرام و گزارش‌های خطای سرور و مرورگر
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadLogs()}
            className="h-9 px-3.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>بروزرسانی وضعیت</span>
          </button>
        </div>

        {diagnostics && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-300">موتور دیتابیس</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {diagnostics.databaseKind === 'd1' ? 'Cloudflare D1' : 'SQLite محلی'}
              </span>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-300">توکن ربات تلگرام</span>
              {diagnostics.hasBotToken ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  متصل
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <XCircle className="w-3.5 h-3.5" />
                  تنظیم‌نشده
                </span>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-300">کلید وب‌هوک</span>
              {diagnostics.hasWebhookSecret ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  تنظیم‌شده
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <XCircle className="w-3.5 h-3.5" />
                  تنظیم‌نشده
                </span>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-300">چت آیدی ادمین</span>
              {diagnostics.hasAdminChatId ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  ثبت‌شده
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <XCircle className="w-3.5 h-3.5" />
                  خالی
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Error Logs List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                گزارش لاگ خطاهای برنامه ({formatPersianNumber(combinedLogs.length)})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                شامل خطاهای API سرور، دیتابیس D1، وب‌هوک تلگرام و خطاهای شبکه مرورگر (اطلاعات محرمانه به‌طور خودکار سانسور می‌شوند)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void handleCopyEntry(
                    'all',
                    JSON.stringify({ diagnostics, logs: combinedLogs }, null, 2)
                  )
                }
                disabled={combinedLogs.length === 0}
                className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedId === 'all' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'all' ? 'کپی شد' : 'کپی گزارش'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadJson}
                disabled={combinedLogs.length === 0}
                className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>خروجی JSON</span>
              </button>

              <button
                type="button"
                disabled={clearing || (serverLogs.length === 0 && clientLogs.length === 0)}
                onClick={handleClearAll}
                className="h-9 px-3 text-xs font-medium bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/60 disabled:opacity-50 text-red-700 dark:text-red-400 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearing ? 'در حال پاک‌سازی...' : 'پاک‌سازی لاگ‌ها'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="جستجو در لاگ خطاها"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجو در مسیر، کد خطا یا متن پیام..."
                className="w-full h-10 pr-9 pl-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <select
              aria-label="فیلتر منبع خطا"
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as 'all' | ErrorLogSource)
              }
              className="h-10 md:w-48 px-3 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="all">همه بخش‌ها</option>
              <option value="server_api">سرور / API</option>
              <option value="database">دیتابیس D1</option>
              <option value="webhook">وب‌هوک تلگرام</option>
              <option value="telegram_api">تلگرام API</option>
              <option value="client">مرورگر / کلاینت</option>
            </select>

            <div
              role="group"
              aria-label="فیلتر سطح خطا"
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start md:self-auto"
            >
              <button
                type="button"
                onClick={() => setLevelFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  levelFilter === 'all'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                همه
              </button>
              <button
                type="button"
                onClick={() => setLevelFilter('error')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  levelFilter === 'error'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                خطاها
              </button>
              <button
                type="button"
                onClick={() => setLevelFilter('warn')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  levelFilter === 'warn'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                هشدارها
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            در حال دریافت گزارش خطاها...
          </div>
        ) : combinedLogs.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              هیچ خطایی در سیستم ثبت نشده است
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              در صورت بروز خطا در درخواست‌های سرور، دیتابیس D1 یا تلگرام، جزئیات کامل فنی در این بخش نمایش داده می‌شود.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {combinedLogs.map((log) => {
              const isExpanded = Boolean(expandedIds[log.id]);
              return (
                <div
                  key={log.id}
                  className="p-4 sm:p-5 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded ${
                            log.level === 'error'
                              ? 'bg-red-100 dark:bg-red-950/80 text-red-800 dark:text-red-300'
                              : 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{log.level === 'error' ? 'خطا' : 'هشدار'}</span>
                        </span>

                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                          {SOURCE_LABELS[log.source] ?? log.source}
                        </span>

                        {log.status_code !== null && log.status_code !== undefined && (
                          <span
                            dir="ltr"
                            className="font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            HTTP {log.status_code}
                          </span>
                        )}

                        {log.route && (
                          <code
                            dir="ltr"
                            className="font-mono text-slate-600 dark:text-slate-400 truncate max-w-full"
                          >
                            {log.route}
                          </code>
                        )}
                      </div>

                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {log.message}
                      </p>

                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        زمان ثبت: {formatPersianDate(log.created_at)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyEntry(
                            log.id,
                            JSON.stringify(log, null, 2)
                          )
                        }
                        className="h-8 px-2.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        {copiedId === log.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === log.id ? 'کپی شد' : 'کپی'}</span>
                      </button>

                      {log.details && (
                        <button
                          type="button"
                          onClick={() => toggleExpanded(log.id)}
                          aria-expanded={isExpanded}
                          className="h-8 px-2.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>{isExpanded ? 'بستن جزئیات' : 'جزئیات فنی'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && log.details && (
                    <pre
                      dir="ltr"
                      className="mt-2 text-xs font-mono bg-slate-900 dark:bg-slate-950 border border-slate-800 text-slate-100 p-3.5 rounded-lg overflow-x-auto whitespace-pre-wrap break-all leading-relaxed"
                    >
                      {log.details}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
