'use client';

import React, { useState } from 'react';
import {
  LayoutDashboard,
  Megaphone,
  FileSpreadsheet,
  Phone,
  Download,
  Settings,
  LogOut,
  Menu,
  X,
  Plus,
  FileDown,
} from 'lucide-react';
import type { NavTab } from '@/lib/client-api';
import { ThemeToggle } from './ThemeToggle';

interface DashboardShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onQuickCsvReport: () => void;
  quickExportBusy: boolean;
  onNewCampaignClick: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'نمای کلی', icon: LayoutDashboard },
  { id: 'campaigns', label: 'کمپین‌ها', icon: Megaphone },
  { id: 'builder', label: 'ساخت بازه و ورودی اکسل', icon: FileSpreadsheet },
  { id: 'directory', label: 'بانک شماره‌ها', icon: Phone },
  { id: 'exports', label: 'مرکز خروجی و گزارش‌ها', icon: Download },
  { id: 'settings', label: 'تنظیمات و کلودفلر D1', icon: Settings },
];

export function DashboardShell({
  activeTab,
  onSelectTab,
  onQuickCsvReport,
  quickExportBusy,
  onNewCampaignClick,
  onLogout,
  children,
}: DashboardShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'نمای کلی';

  const handleNavClick = (id: NavTab) => {
    onSelectTab(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 dark:bg-black/70 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Right-Hand RTL Sidebar */}
      <aside
        className={`fixed inset-y-0 right-0 z-50 w-64 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-base font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            مدیریت رضایت تلگرام
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="بستن منو"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="منوی اصلی داشبورد" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/80'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            <span>دیتابیس کلودفلر D1</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>فقط با رضایت مالک شماره</span>
          </div>
          <ThemeToggle variant="sidebar" />
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-700 dark:hover:text-red-300 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>خروج از پنل</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: 3 zones */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">داشبورد</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">{activeLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle variant="compact" />

            <button
              type="button"
              onClick={onQuickCsvReport}
              disabled={quickExportBusy}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <FileDown className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
              <span>{quickExportBusy ? 'در حال ساخت...' : 'گزارش سریع CSV'}</span>
            </button>

            <button
              type="button"
              onClick={onNewCampaignClick}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 dark:bg-blue-600 hover:bg-blue-800 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>کمپین جدید</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
