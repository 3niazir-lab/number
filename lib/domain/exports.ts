import type {
  PhoneVerificationStatus,
  QueueProcessingEstimate,
} from './types';

export interface ExportableNumberRow {
  phone_e164: string;
  status: PhoneVerificationStatus;
}

/**
 * Filters strictly to telegram_confirmed records only.
 * Never exports not_verified records.
 */
export function filterConfirmedNumbers(
  records: ExportableNumberRow[]
): string[] {
  const unique = new Set<string>();
  for (const row of records) {
    if (row.status === 'telegram_confirmed' && row.phone_e164) {
      unique.add(row.phone_e164);
    }
  }
  return Array.from(unique);
}

/**
 * TXT export: one E.164 phone number per line, confirmed only.
 */
export function formatTxtExport(records: ExportableNumberRow[]): string {
  const confirmed = filterConfirmedNumbers(records);
  return confirmed.join('\n');
}

/**
 * CSV export: single column named phone_e164, confirmed numbers only.
 */
export function formatCsvExport(records: ExportableNumberRow[]): string {
  const confirmed = filterConfirmedNumbers(records);
  return ['phone_e164', ...confirmed].join('\r\n');
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) on text fields.
 */
export function sanitizeCsvCell(value: string): string {
  const str = String(value ?? '');
  const trimmedStart = str.replace(/^[\s]+/, '');
  const needsPrefix = /^[=+\-@\t\r]/.test(trimmedStart);
  const safe = needsPrefix ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export interface CampaignSummaryReportRow {
  name: string;
  code: string;
  status: string;
  confirmed_count: number;
  not_verified_count: number;
  total_count: number;
  created_at: string;
}

/**
 * Quick CSV summary report of campaigns (with UTF-8 BOM for Persian Excel compatibility).
 */
export function formatCampaignReportCsv(
  campaigns: CampaignSummaryReportRow[]
): string {
  const header = [
    'campaign_name',
    'campaign_code',
    'status',
    'telegram_confirmed_count',
    'not_verified_count',
    'total_records',
    'created_at',
  ].join(',');

  const lines = campaigns.map((c) =>
    [
      sanitizeCsvCell(c.name),
      sanitizeCsvCell(c.code),
      sanitizeCsvCell(c.status),
      String(c.confirmed_count),
      String(c.not_verified_count),
      String(c.total_count),
      sanitizeCsvCell(c.created_at),
    ].join(',')
  );

  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

/**
 * XLSX row mapper: single column "Phone Number", confirmed numbers only.
 */
export function buildXlsxRows(
  records: ExportableNumberRow[]
): Array<{ 'Phone Number': string }> {
  return filterConfirmedNumbers(records).map((phone) => ({
    'Phone Number': phone,
  }));
}

/**
 * Estimates processing time ONLY for queued bookkeeping records and export generation.
 * Never fabricates a completion time for customer opt-in responses.
 */
export function estimateQueueProcessing(
  queuedRecordsCount: number,
  exportRecordsCount: number
): QueueProcessingEstimate {
  const safeQueued = Math.max(0, Math.floor(queuedRecordsCount));
  const safeExport = Math.max(0, Math.floor(exportRecordsCount));

  // Cloudflare Queues + D1 batch write estimate: ~1,000 records / sec
  const estimatedQueueSeconds =
    safeQueued === 0 ? 0 : Math.max(1, Math.ceil(safeQueued / 1000));

  // Export generation + R2 upload estimate: ~10,000 rows / sec
  const estimatedExportSeconds =
    safeExport === 0 ? 0 : Math.max(1, Math.ceil(safeExport / 10000));

  return {
    queuedRecordsCount: safeQueued,
    exportRecordsCount: safeExport,
    estimatedQueueSeconds,
    estimatedExportSeconds,
    totalProcessingSeconds: estimatedQueueSeconds + estimatedExportSeconds,
    noteFa:
      'این برآورد فقط مربوط به پردازش صف‌های داخلی و تولید فایل خروجی است؛ زمان پاسخ‌گویی و ارسال شماره توسط مشتریان قابل پیش‌بینی نیست.',
  };
}
