'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  apiFetch,
  type AppSettingsItem,
  type CampaignItem,
  type ExportFormat,
  type NavTab,
  type OverviewMetrics,
} from '@/lib/client-api';
import { AdminAuthGate } from './AdminAuthGate';
import { DashboardShell } from './DashboardShell';
import { OverviewSection } from './OverviewSection';
import { CampaignsSection } from './CampaignsSection';
import { NumberBuilderSection } from './NumberBuilderSection';
import { NumbersDirectorySection } from './NumbersDirectorySection';
import { ExportCenterSection } from './ExportCenterSection';
import { SettingsCloudflareSection } from './SettingsCloudflareSection';

interface AuthBootstrapState {
  checked: boolean;
  needsClaim: boolean;
  envPasscodeActive: boolean;
}

export function OptInDashboardApp() {
  const [authBootstrap, setAuthBootstrap] = useState<AuthBootstrapState>({
    checked: false,
    needsClaim: false,
    envPasscodeActive: false,
  });
  const [token, setToken] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [settings, setSettings] = useState<AppSettingsItem | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [quickExportBusy, setQuickExportBusy] = useState(false);

  const checkAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth');
      const data = await res.json();
      setAuthBootstrap({
        checked: true,
        needsClaim: Boolean(data.needsClaim),
        envPasscodeActive: Boolean(data.envPasscodeActive),
      });
    } catch {
      setAuthBootstrap({ checked: true, needsClaim: false, envPasscodeActive: false });
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setAuthBootstrap({
          checked: true,
          needsClaim: Boolean(data.needsClaim),
          envPasscodeActive: Boolean(data.envPasscodeActive),
        });
      })
      .catch(() => {
        if (!active) return;
        setAuthBootstrap({ checked: true, needsClaim: false, envPasscodeActive: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshAllData = useCallback(async () => {
    if (!token) return;
    setLoadingData(true);
    setLoadError(null);
    try {
      const data = await apiFetch<{
        metrics: OverviewMetrics;
        campaigns: CampaignItem[];
        settings: AppSettingsItem;
      }>('/api/overview', token);
      setMetrics(data.metrics);
      setCampaigns(data.campaigns);
      setSettings(data.settings);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعات داشبورد');
    } finally {
      setLoadingData(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiFetch<{
      metrics: OverviewMetrics;
      campaigns: CampaignItem[];
      settings: AppSettingsItem;
    }>('/api/overview', token)
      .then((data) => {
        if (!active) return;
        setMetrics(data.metrics);
        setCampaigns(data.campaigns);
        setSettings(data.settings);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعات داشبورد');
      });
    return () => {
      active = false;
    };
  }, [token]);

  const triggerQuickDownload = async (format: ExportFormat) => {
    if (!token) return;
    setQuickExportBusy(true);
    try {
      const res = await apiFetch<{ downloadUrl: string }>('/api/exports', token, {
        method: 'POST',
        body: JSON.stringify({ format, campaignId: null }),
      });
      const a = document.createElement('a');
      a.href = res.downloadUrl;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'خطا در تولید گزارش سریع');
    } finally {
      setQuickExportBusy(false);
    }
  };

  const handleNewCampaignAction = () => {
    setActiveTab('campaigns');
    setShowCreateModal(true);
  };

  const handleLogout = () => {
    setToken(null);
    setMetrics(null);
    setCampaigns([]);
    setSettings(null);
    checkAuthStatus();
  };

  if (!authBootstrap.checked) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-600 dark:text-slate-300">
        در حال آماده‌سازی سامانه...
      </div>
    );
  }

  if (!token) {
    return (
      <AdminAuthGate
        needsClaim={authBootstrap.needsClaim}
        envPasscodeActive={authBootstrap.envPasscodeActive}
        onAuthenticated={(newToken) => setToken(newToken)}
      />
    );
  }

  return (
    <DashboardShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onQuickCsvReport={() => triggerQuickDownload('report_csv')}
      quickExportBusy={quickExportBusy}
      onNewCampaignClick={handleNewCampaignAction}
      onLogout={handleLogout}
    >
      {loadError && (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {loadError}
        </div>
      )}

      {!metrics || !settings ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
              />
            ))}
          </div>
          <div className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        </div>
      ) : (
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
        >
          {activeTab === 'overview' && (
            <OverviewSection
              metrics={metrics}
              campaigns={campaigns}
              onNavigate={setActiveTab}
              onQuickXlsxExport={() => triggerQuickDownload('xlsx')}
              onQuickCsvExport={() => triggerQuickDownload('csv')}
            />
          )}

          {activeTab === 'campaigns' && (
            <CampaignsSection
              token={token}
              botUsername={settings.botUsername}
              campaigns={campaigns}
              onRefresh={refreshAllData}
              showCreateModal={showCreateModal}
              setShowCreateModal={setShowCreateModal}
            />
          )}

          {activeTab === 'builder' && (
            <NumberBuilderSection
              token={token}
              campaigns={campaigns}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'directory' && (
            <NumbersDirectorySection
              token={token}
              campaigns={campaigns}
              onRefreshGlobal={refreshAllData}
            />
          )}

          {activeTab === 'exports' && (
            <ExportCenterSection token={token} campaigns={campaigns} />
          )}

          {activeTab === 'settings' && (
            <SettingsCloudflareSection
              token={token}
              settings={settings}
              campaigns={campaigns}
              onRefresh={refreshAllData}
            />
          )}
        </motion.div>
      )}
      {loadingData && metrics && (
        <span className="sr-only">در حال همگام‌سازی داده‌ها</span>
      )}
    </DashboardShell>
  );
}
