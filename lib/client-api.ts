'use client';

export type NavTab =
  | 'overview'
  | 'campaigns'
  | 'builder'
  | 'directory'
  | 'exports'
  | 'settings';

export type CampaignStatus = 'draft' | 'collecting' | 'completed' | 'cancelled';
export type PhoneVerificationStatus = 'telegram_confirmed' | 'not_verified';
export type PhoneRecordSource = 'telegram_contact_share' | 'range_builder' | 'excel_import';
export type ExportFormat = 'xlsx' | 'csv' | 'txt' | 'report_csv';

export interface CampaignItem {
  id: string;
  code: string;
  name: string;
  status: CampaignStatus;
  created_at: string;
  completed_at: string | null;
  confirmed_count: number;
  not_verified_count: number;
  total_count: number;
}

export interface PhoneRecordItem {
  id: string;
  phone_e164: string;
  masked_phone: string;
  campaign_id: string;
  campaign_name: string;
  status: PhoneVerificationStatus;
  consent_at: string | null;
  source: PhoneRecordSource;
  created_at: string;
}

export interface ExportJobItem {
  id: string;
  campaign_id: string | null;
  campaign_name: string | null;
  format: ExportFormat;
  record_count: number;
  status: 'ready' | 'expired';
  created_at: string;
  expires_at: string;
}

export interface AppSettingsItem {
  botUsername: string;
  hasBotToken: boolean;
  hasWebhookSecret: boolean;
  adminChatId: string;
  retentionDays: number;
  adminClaimed: boolean;
  envPasscodeActive: boolean;
  webhookUrlPreview: string;
}

export interface OverviewMetrics {
  total_records: number;
  confirmed_count: number;
  not_verified_count: number;
  total_campaigns: number;
  active_campaigns: number;
  completed_campaigns: number;
  recentConfirmed: PhoneRecordItem[];
  queueEstimate: {
    estimatedExportMs: number;
    estimatedQueueBatchSeconds: number;
  };
}

export function formatPersianNumber(n: number): string {
  return new Intl.NumberFormat('fa-IR').format(n);
}

export function formatPersianDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export async function apiFetch<T>(
  path: string,
  token: string,
  init?: RequestInit
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init?.body instanceof FormData) && init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'خطا در ارتباط با سرور');
  }
  return data as T;
}
