'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  FileSpreadsheet,
  Download,
  Settings,
  LogOut,
  Plus,
  Menu,
  X,
  ShieldCheck,
  Hash,
  BookOpen,
  Sun,
  Moon,
  AlertTriangle,
} from 'lucide-react';
import { motion } from 'motion/react';
import AuthGate from './AuthGate';
import OverviewView from './OverviewView';
import CampaignsView from './CampaignsView';
import NumbersImportView from './NumbersImportView';
import NumberGeneratorView from './NumberGeneratorView';
import ExportsView from './ExportsView';
import SettingsView from './SettingsView';
import GuideView from './GuideView';
import ErrorLogsView from './ErrorLogsView';
import type {
  Campaign,
  QueueProcessingEstimate,
  SystemSettings,
} from '@/lib/domain/types';
import { apiFetch, downloadAuthenticatedFile } from '@/lib/client/api';
import { addClientErrorLog } from '@/lib/client/error-logger';
import { useThemeMode } from '@/lib/client/theme';

type ActiveTab =
  | 'overview'
  | 'campaigns'
  | 'numbers'
  | 'generator'
  | 'exports'
  | 'guide'
  | 'logs'
  | 'settings';

interface OverviewPayload {
  summary: {
    confirmedTotal: number;
    notVerifiedTotal: number;
    totalRecords: number;
    collectingCampaigns: number;
    totalCampaigns: number;
  };
  campaigns: Campaign[];
  recentNumbers: Array<{
    id: string;
    phone_masked: string;
    campaign_id: string;
    campaign_name?: string;
    campaign_code?: string;
    status: 'telegram_confirmed' | 'not_verified';
    consent_at: string | null;
    source: string;
    created_at: string;
  }>;
  estimate: QueueProcessingEstimate;
  settings: SystemSettings;
}

const TAB_TITLES: Record<ActiveTab, string> = {
  overview: 'نمای کلی',
  campaigns: 'کمپین‌ها و ربات تلگرام',
  numbers: 'شماره‌ها و ورودی اکسل',
  generator: 'تولید رنج شماره',
  exports: 'مرکز خروجی‌ها',
  guide: 'راهنمای وب‌هوک و کار با سایت',
  logs: 'گزارش خطاهای برنامه',
  settings: 'تنظیمات و استقرار کلودفلر',
};

export default function DashboardApp() {
  const { theme, toggleTheme } = useThemeMode();
  const [authChecking, setAuthChecking] = useState(true);
  const [authMode, setAuthMode] = useState<'claim_required' | 'login_required'>(
    'login_required'
  );
  const [token, setToken] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [quickCsvBusy, setQuickCsvBusy] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    const onWindowError = (event: ErrorEvent) => {
      addClientErrorLog({
        source: 'client',
        level: 'error',
        route: event.filename || 'window',
        message: event.message || 'خطای غیرمنتظره رابط کاربری',
        details: event.error instanceof Error ? event.error.stack ?? null : null,
      });
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      addClientErrorLog({
        source: 'client',
        level: 'error',
        route: 'promise',
        message:
          reason instanceof Error
            ? reason.message
            : 'خطای پردازش ناهمگام در مرورگر',
        details: reason instanceof Error ? reason.stack ?? null : String(reason),
      });
    };

    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth')
      .then((r) => r.json())
      .then((res: { mode: 'claim_required' | 'login_required' }) => {
        if (!active) return;
        setAuthMode(res.mode);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setAuthChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const refreshAll = useCallback(async () => {
    if (!token) return;
    setLoadingData(true);
    try {
      const payload = await apiFetch<OverviewPayload>('/api/overview', token);
      setData(payload);
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'خطا در دریافت اطلاعات داشبورد.',
      });
    } finally {
      setLoadingData(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiFetch<OverviewPayload>('/api/overview', token)
      .then((payload) => {
        if (active) setData(payload);
      })
      .catch((err) => {
        if (active) {
          setToast({
            type: 'error',
            text: err instanceof Error ? err.message : 'خطا در دریافت اطلاعات داشبورد.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleLogout() {
    if (token) {
      await fetch('/api/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'logout' }),
      }).catch(() => undefined);
    }
    setToken(null);
    setData(null);
  }

  async function handleQuickCsvExport() {
    if (!token) return;
    setQuickCsvBusy(true);
    setToast(null);
    try {
      const res = await apiFetch<{ downloadUrl: string }>('/api/exports', token, {
        method: 'POST',
        body: JSON.stringify({ format: 'csv', campaignId: null }),
      });
      await downloadAuthenticatedFile(
        res.downloadUrl,
        token,
        'telegram-confirmed-numbers.csv'
      );
      setToast({
        type: 'success',
        text: 'فایل CSV شماره‌های تایید شده با موفقیت آماده و دانلود شد.',
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'خروجی CSV انجام نشد.',
      });
    } finally {
      setQuickCsvBusy(false);
    }
  }

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        در حال بررسی وضعیت سامانه...
      </div>
    );
  }

  if (!token) {
    return (
      <AuthGate
        mode={authMode}
        onAuthenticated={(newToken) => {
          setToken(newToken);
          setAuthMode('login_required');
        }}
      />
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'نمای کلی', icon: LayoutDashboard },
    { id: 'campaigns', label: 'کمپین‌ها و ربات', icon: FolderKanban },
    { id: 'numbers', label: 'شماره‌ها و ورودی اکسل', icon: FileSpreadsheet },
    { id: 'generator', label: 'تولید رنج شماره', icon: Hash },
    { id: 'exports', label: 'مرکز خروجی‌ها', icon: Download },
    { id: 'guide', label: 'راهنمای وب‌هوک و سایت', icon: BookOpen },
    { id: 'logs', label: 'گزارش خطاها', icon: AlertTriangle },
    { id: 'settings', label: 'تنظیمات و کلودفلر', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex transition-colors duration-150">
      {/* Desktop Sidebar (RTL right side) */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex-col justify-between">
        <div>
          <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              مدیریت تایید تلگرام
            </span>
          </div>

          <nav aria-label="منوی اصلی" className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full h-10 px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600 shrink-0" />
            )}
            <span>{theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full h-10 px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>خروج از حساب</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200 dark:border-slate-800">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  مدیریت تایید تلگرام
                </span>
                <button
                  type="button"
                  aria-label="بستن منو"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="space-y-1 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full h-10 px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 whitespace-nowrap"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 shrink-0" />
                )}
                <span>{theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full h-10 px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>خروج از حساب</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="باز کردن منو"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden h-10 w-10 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              <span className="text-slate-400 dark:text-slate-500 font-normal hidden sm:inline">
                پنل مدیریت /{' '}
              </span>
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'تغییر به تم روشن' : 'تغییر به تم تاریک'}
              className="h-10 w-10 sm:w-auto sm:px-3 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span className="hidden md:inline">تم روشن</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-slate-600" />
                  <span className="hidden md:inline">تم تاریک</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={quickCsvBusy}
              onClick={handleQuickCsvExport}
              className="hidden sm:inline-flex h-10 px-3.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{quickCsvBusy ? 'در حال آماده‌سازی...' : 'خروجی سریع CSV'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('campaigns')}
              className="h-10 px-4 bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>کمپین جدید</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {toast && (
            <div
              role="status"
              className={`mb-5 rounded-xl px-4 py-3 text-sm border flex flex-wrap items-center justify-between gap-3 ${
                toast.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
              }`}
            >
              <span>{toast.text}</span>
              <div className="flex items-center gap-3 shrink-0">
                {toast.type === 'error' && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('logs');
                      setToast(null);
                    }}
                    className="text-xs font-medium underline"
                  >
                    مشاهده گزارش خطاها
                  </button>
                )}
                <button
                  type="button"
                  aria-label="بستن پیام"
                  onClick={() => setToast(null)}
                  className="text-xs underline"
                >
                  بستن
                </button>
              </div>
            </div>
          )}

          {!data && loadingData ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
                >
                  <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/2 mb-4" />
                  <div className="h-6 bg-slate-100 dark:bg-slate-800 rounded w-1/3" />
                </div>
              ))}
            </div>
          ) : data ? (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'overview' && (
                <OverviewView
                  summary={data.summary}
                  campaigns={data.campaigns}
                  recentNumbers={data.recentNumbers}
                  estimate={data.estimate}
                  settings={data.settings}
                  onNavigate={(tab) => setActiveTab(tab)}
                  onQuickCsvExport={handleQuickCsvExport}
                />
              )}
              {activeTab === 'campaigns' && (
                <CampaignsView
                  token={token}
                  campaigns={data.campaigns}
                  botUsername={data.settings.bot_username}
                  onRefresh={refreshAll}
                />
              )}
              {activeTab === 'numbers' && (
                <NumbersImportView
                  token={token}
                  campaigns={data.campaigns}
                  onDataChanged={refreshAll}
                />
              )}
              {activeTab === 'generator' && (
                <NumberGeneratorView
                  token={token}
                  campaigns={data.campaigns}
                  onDataChanged={refreshAll}
                />
              )}
              {activeTab === 'exports' && (
                <ExportsView token={token} campaigns={data.campaigns} />
              )}
              {activeTab === 'guide' && <GuideView settings={data.settings} />}
              {activeTab === 'logs' && <ErrorLogsView token={token} />}
              {activeTab === 'settings' && (
                <SettingsView
                  token={token}
                  settings={data.settings}
                  onRefresh={refreshAll}
                />
              )}
            </motion.div>
          ) : null}
        </main>
      </div>
    </div>
  );
}
