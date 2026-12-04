export type CampaignStatus =
  | 'draft'
  | 'collecting'
  | 'paused'
  | 'completed'
  | 'cancelled';

export type PhoneVerificationStatus = 'telegram_confirmed' | 'not_verified';

export type RecordSource =
  | 'telegram_contact_share'
  | 'excel_import'
  | 'csv_import'
  | 'range_generator';

export type ExportFormat = 'xlsx' | 'csv' | 'txt' | 'csv_report';

export type ExportJobStatus = 'queued' | 'processing' | 'ready' | 'expired' | 'failed';

export interface Campaign {
  id: string;
  code: string;
  name: string;
  status: CampaignStatus;
  target_count: number | null;
  created_at: string;
  completed_at: string | null;
  confirmed_count: number;
  not_verified_count: number;
  total_count: number;
}

export interface VerifiedNumberRecord {
  id: string;
  phone_e164: string;
  campaign_id: string;
  campaign_name?: string;
  campaign_code?: string;
  status: PhoneVerificationStatus;
  consent_at: string | null;
  source: RecordSource;
  created_at: string;
}

export interface ExportJob {
  id: string;
  campaign_id: string | null;
  campaign_name?: string | null;
  format: ExportFormat;
  status: ExportJobStatus;
  record_count: number;
  r2_object_key: string | null;
  download_token: string;
  expires_at: string;
  created_at: string;
}

export interface SystemSettings {
  bot_username: string;
  admin_chat_id: string;
  retention_days: number;
  notify_on_complete: boolean;
  has_bot_token: boolean;
  has_webhook_secret: boolean;
  webhook_secret_path: string;
}

export interface QueueProcessingEstimate {
  queuedRecordsCount: number;
  exportRecordsCount: number;
  estimatedQueueSeconds: number;
  estimatedExportSeconds: number;
  totalProcessingSeconds: number;
  noteFa: string;
}

export type ErrorLogLevel = 'error' | 'warn';

export type ErrorLogSource =
  | 'server_api'
  | 'webhook'
  | 'database'
  | 'telegram_api'
  | 'client';

export interface ErrorLogRecord {
  id: string;
  source: ErrorLogSource;
  level: ErrorLogLevel;
  route: string | null;
  status_code: number | null;
  message: string;
  details: string | null;
  created_at: string;
}

export interface SystemDiagnostics {
  databaseKind: 'd1' | 'sqlite';
  databaseHealthy: boolean;
  hasBotToken: boolean;
  hasWebhookSecret: boolean;
  hasAdminChatId: boolean;
  hasR2Bucket: boolean;
  campaignsCount: number;
  numbersCount: number;
  errorLogsCount: number;
  checkedAt: string;
}
