'use client';

import React, { useState } from 'react';
import {
  Plus,
  Copy,
  Check,
  Play,
  Pause,
  CheckCircle2,
  Trash2,
  ExternalLink,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  formatPersianDate,
  formatPersianNumber,
  type CampaignItem,
  type CampaignStatus,
} from '@/lib/client-api';

interface CampaignsSectionProps {
  token: string;
  botUsername: string;
  campaigns: CampaignItem[];
  onRefresh: () => Promise<void>;
  showCreateModal: boolean;
  setShowCreateModal: (open: boolean) => void;
}

const STATUS_META: Record<CampaignStatus, { label: string; colorClass: string }> = {
  collecting: { label: 'در حال جمع‌آوری رضایت', colorClass: 'text-emerald-700 dark:text-emerald-400' },
  draft: { label: 'متوقف / پیش‌نویس', colorClass: 'text-amber-700 dark:text-amber-400' },
  completed: { label: 'تکمیل‌شده', colorClass: 'text-blue-700 dark:text-blue-400' },
  cancelled: { label: 'لغوشده', colorClass: 'text-red-700 dark:text-red-400' },
};

export function CampaignsSection({
  token,
  botUsername,
  campaigns,
  onRefresh,
  showCreateModal,
  setShowCreateModal,
}: CampaignsSectionProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (name.trim().length < 3) {
      setError('نام کمپین باید حداقل ۳ کاراکتر باشد.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/campaigns', token, {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), code: code.trim() || undefined }),
      });
      setName('');
      setCode('');
      setShowCreateModal(false);
      setNotice('کمپین جدید با موفقیت در دیتابیس D1 ایجاد شد.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ایجاد کمپین');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id: string, status: CampaignStatus) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        campaign: CampaignItem;
        notificationResult?: { notified?: boolean; reason?: string } | null;
      }>(`/api/campaigns/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (status === 'completed') {
        if (res.notificationResult?.notified) {
          setNotice('کمپین تکمیل شد و اعلان پایان به چت ادمین در تلگرام ارسال گردید.');
        } else {
          setNotice(
            'کمپین تکمیل شد. برای ارسال خودکار اعلان تلگرام، توکن ربات و شناسه چت ادمین را در تنظیمات وارد کنید.'
          );
        }
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تغییر وضعیت کمپین');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/campaigns/${id}`, token, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice('کمپین و تمام شماره‌های مرتبط با آن حذف شدند.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در حذف کمپین');
    }
  };

  const handleCopyLink = async (camp: CampaignItem) => {
    const link = `https://t.me/${botUsername}?start=${camp.code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(camp.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">مدیریت کمپین‌های جمع‌آوری رضایت</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            هر کمپین دارای کد اختصاصی و لینک ربات تلگرام است تا مشتریان با اختیار خود شماره را ارسال کنند.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(!showCreateModal)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 dark:bg-blue-600 hover:bg-blue-800 dark:hover:bg-blue-500 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{showCreateModal ? 'بستن فرم' : 'ایجاد کمپین جدید'}</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {showCreateModal && (
        <form
          onSubmit={handleCreate}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">ساخت کمپین جدید</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="camp-name" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                عنوان کمپین
              </label>
              <input
                id="camp-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثلاً: تأیید رضایت مشتریان تابستان ۱۴۰۵"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                required
              />
            </div>

            <div>
              <label htmlFor="camp-code" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                کد اختصاصی کمپین (اختیاری - انگلیسی)
              </label>
              <input
                id="camp-code"
                type="text"
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="SUMMER1405"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3.5 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-blue-700 dark:bg-blue-600 hover:bg-blue-800 dark:hover:bg-blue-500 text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'در حال ثبت...' : 'ذخیره کمپین'}
            </button>
          </div>
        </form>
      )}

      {/* Campaigns List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {campaigns.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            هیچ کمپینی وجود ندارد. برای شروع دکمه «ایجاد کمپین جدید» را بزنید.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {campaigns.map((camp) => {
              const meta = STATUS_META[camp.status] || {
                label: camp.status,
                colorClass: 'text-slate-600 dark:text-slate-300',
              };
              const botLink = `https://t.me/${botUsername}?start=${camp.code}`;
              return (
                <div
                  key={camp.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{camp.name}</h3>
                      <span className={`text-xs font-medium ${meta.colorClass}`}>
                        · {meta.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        کد: <strong className="font-mono text-slate-800 dark:text-slate-200">{camp.code}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        تأییدشده: <strong className="text-emerald-700 dark:text-emerald-400">{formatPersianNumber(camp.confirmed_count)}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        در انتظار رضایت: <strong className="text-amber-700 dark:text-amber-400">{formatPersianNumber(camp.not_verified_count)}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>ایجاد: {formatPersianDate(camp.created_at)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span dir="ltr" className="text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded">
                        {botLink}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyLink(camp)}
                        className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-medium cursor-pointer px-2 py-1 rounded hover:bg-blue-50 dark:hover:bg-blue-950/50"
                        aria-label={`کپی لینک کمپین ${camp.name}`}
                      >
                        {copiedId === camp.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                            <span className="text-emerald-700 dark:text-emerald-400">کپی شد</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>کپی لینک ربات</span>
                          </>
                        )}
                      </button>
                      <a
                        href={botLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>باز کردن در تلگرام</span>
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {camp.status !== 'collecting' && camp.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(camp.id, 'collecting')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span>شروع / ادامه</span>
                      </button>
                    )}

                    {camp.status === 'collecting' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(camp.id, 'draft')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <Pause className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                        <span>توقف موقت</span>
                      </button>
                    )}

                    {camp.status !== 'completed' && camp.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(camp.id, 'completed')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-medium text-blue-800 dark:text-blue-300 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>پایان و اعلان</span>
                      </button>
                    )}

                    {camp.status !== 'cancelled' && camp.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(camp.id, 'cancelled')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>لغو</span>
                      </button>
                    )}

                    {confirmDeleteId === camp.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(camp.id)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer"
                        >
                          تأیید حذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          انصراف
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(camp.id)}
                        aria-label={`حذف کمپین ${camp.name}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800/70 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
