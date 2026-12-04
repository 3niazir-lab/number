import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { maskPhoneE164 } from './phone';

export type CampaignStatus = 'draft' | 'collecting' | 'completed' | 'cancelled';
export type PhoneVerificationStatus = 'telegram_confirmed' | 'not_verified';
export type PhoneRecordSource = 'telegram_contact_share' | 'range_builder' | 'excel_import';
export type ExportFormat = 'xlsx' | 'csv' | 'txt' | 'report_csv';

export interface CampaignRow {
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

export interface PhoneRecordRow {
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

export interface ExportJobRow {
  id: string;
  campaign_id: string | null;
  campaign_name: string | null;
  format: ExportFormat;
  record_count: number;
  status: 'ready' | 'expired';
  created_at: string;
  expires_at: string;
}

export interface AppSettingsView {
  botUsername: string;
  hasBotToken: boolean;
  hasWebhookSecret: boolean;
  adminChatId: string;
  retentionDays: number;
  adminClaimed: boolean;
  envPasscodeActive: boolean;
  webhookUrlPreview: string;
}

const globalForDb = globalThis as typeof globalThis & {
  __optinDbInstance?: DatabaseSync;
};

export function getDb(): DatabaseSync {
  if (globalForDb.__optinDbInstance) return globalForDb.__optinDbInstance;

  const dataDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, 'optin-d1.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'collecting', 'completed', 'cancelled')),
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS phone_records (
      id TEXT PRIMARY KEY,
      phone_e164 TEXT NOT NULL UNIQUE,
      campaign_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('telegram_confirmed', 'not_verified')),
      consent_at TEXT,
      source TEXT NOT NULL CHECK (source IN ('telegram_contact_share', 'range_builder', 'excel_import')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_phone_records_campaign_status
      ON phone_records (campaign_id, status);

    CREATE INDEX IF NOT EXISTS idx_phone_records_status_created
      ON phone_records (status, created_at DESC);

    CREATE TABLE IF NOT EXISTS webhook_updates (
      update_id INTEGER PRIMARY KEY,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS export_jobs (
      id TEXT PRIMARY KEY,
      campaign_id TEXT,
      format TEXT NOT NULL CHECK (format IN ('xlsx', 'csv', 'txt', 'report_csv')),
      record_count INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ready', 'expired')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  seedInitialDataIfEmpty(db);
  globalForDb.__optinDbInstance = db;
  return db;
}

function seedInitialDataIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM campaigns').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date();
  const isoAgo = (hours: number) => new Date(now.getTime() - hours * 3600_000).toISOString();

  const camp1 = randomUUID();
  const camp2 = randomUUID();
  const camp3 = randomUUID();

  const insertCamp = db.prepare(
    'INSERT INTO campaigns (id, code, name, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertCamp.run(camp1, 'SPRING1405', 'تأیید رضایت باشگاه مشتریان بهار', 'collecting', isoAgo(72), null);
  insertCamp.run(camp2, 'VIPCLUB01', 'فراخوان عضویت کانال ویژه مشتریان', 'collecting', isoAgo(36), null);
  insertCamp.run(camp3, 'AUTUMN04', 'به‌روزرسانی شماره‌های تأییدشده پاییز', 'completed', isoAgo(240), isoAgo(120));

  const insertNum = db.prepare(`
    INSERT INTO phone_records (id, phone_e164, campaign_id, status, consent_at, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(phone_e164) DO NOTHING
  `);

  const confirmedSeeds = [
    ['+989121048821', camp1, isoAgo(65), 'telegram_contact_share'],
    ['+989122904115', camp1, isoAgo(54), 'telegram_contact_share'],
    ['+989358120934', camp1, isoAgo(48), 'telegram_contact_share'],
    ['+989197743012', camp1, isoAgo(22), 'telegram_contact_share'],
    ['+989365018842', camp1, isoAgo(11), 'telegram_contact_share'],
    ['+989128831940', camp2, isoAgo(28), 'telegram_contact_share'],
    ['+989104429103', camp2, isoAgo(14), 'telegram_contact_share'],
    ['+989391125507', camp2, isoAgo(4), 'telegram_contact_share'],
    ['+989125501928', camp3, isoAgo(180), 'telegram_contact_share'],
    ['+989153304419', camp3, isoAgo(160), 'telegram_contact_share'],
  ] as const;

  for (const [phone, cid, ts, src] of confirmedSeeds) {
    insertNum.run(randomUUID(), phone, cid, 'telegram_confirmed', ts, src, ts);
  }

  const pendingSeeds = [
    ['+989120001001', camp1, isoAgo(70), 'range_builder'],
    ['+989120001002', camp1, isoAgo(70), 'range_builder'],
    ['+989120001003', camp1, isoAgo(70), 'range_builder'],
    ['+989124007710', camp1, isoAgo(60), 'excel_import'],
    ['+989354007711', camp1, isoAgo(60), 'excel_import'],
    ['+989194007712', camp2, isoAgo(30), 'excel_import'],
  ] as const;

  for (const [phone, cid, ts, src] of pendingSeeds) {
    insertNum.run(randomUUID(), phone, cid, 'not_verified', null, src, ts);
  }

  const upsertSetting = db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO NOTHING
  `);
  const ts = now.toISOString();
  upsertSetting.run('bot_username', 'OptInVerifyBot', ts);
  upsertSetting.run('admin_chat_id', '', ts);
  upsertSetting.run('retention_days', '90', ts);
}

export function getSetting(key: string): string | null {
  const db = getDb();
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, value, now);
}

export function listCampaigns(): CampaignRow[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT
      c.id,
      c.code,
      c.name,
      c.status,
      c.created_at,
      c.completed_at,
      COALESCE(SUM(CASE WHEN p.status = 'telegram_confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_count,
      COALESCE(SUM(CASE WHEN p.status = 'not_verified' THEN 1 ELSE 0 END), 0) AS not_verified_count,
      COUNT(p.id) AS total_count
    FROM campaigns c
    LEFT JOIN phone_records p ON p.campaign_id = c.id
    GROUP BY c.id
    ORDER BY c.created_at DESC
  `).all() as unknown as CampaignRow[];

  return rows;
}

export function createCampaign(name: string, customCode?: string): CampaignRow {
  const db = getDb();
  const id = randomUUID();
  const cleanCode =
    (customCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '') ||
    `CMP${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO campaigns (id, code, name, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, cleanCode, name.trim(), 'collecting', now, null);

  return {
    id,
    code: cleanCode,
    name: name.trim(),
    status: 'collecting',
    created_at: now,
    completed_at: null,
    confirmed_count: 0,
    not_verified_count: 0,
    total_count: 0,
  };
}

export function updateCampaignStatus(id: string, status: CampaignStatus): CampaignRow | null {
  const db = getDb();
  const completedAt = status === 'completed' ? new Date().toISOString() : null;
  const info = db
    .prepare('UPDATE campaigns SET status = ?, completed_at = ? WHERE id = ?')
    .run(status, completedAt, id);

  if (info.changes === 0) return null;
  const all = listCampaigns();
  return all.find((c) => c.id === id) || null;
}

export function deleteCampaignAndRecords(id: string): boolean {
  const db = getDb();
  const info = db.prepare('DELETE FROM campaigns WHERE id = ?').run(id);
  return info.changes > 0;
}

export interface InsertBatchSummary {
  insertedCount: number;
  duplicateSkippedCount: number;
  totalSubmitted: number;
}

/**
 * Inserts generated range numbers or Excel-imported numbers strictly as `not_verified`.
 * Deduplicates by `phone_e164` unique constraint (`ON CONFLICT DO NOTHING`).
 */
export function insertPendingNumbersBatch(
  campaignId: string,
  numbers: string[],
  source: 'range_builder' | 'excel_import'
): InsertBatchSummary {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO phone_records (id, phone_e164, campaign_id, status, consent_at, source, created_at)
    VALUES (?, ?, ?, 'not_verified', NULL, ?, ?)
    ON CONFLICT(phone_e164) DO NOTHING
  `);

  let insertedCount = 0;
  let duplicateSkippedCount = 0;

  db.exec('BEGIN');
  try {
    for (const phone of numbers) {
      const res = stmt.run(randomUUID(), phone, campaignId, source, now);
      if (res.changes > 0) {
        insertedCount++;
      } else {
        duplicateSkippedCount++;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    insertedCount,
    duplicateSkippedCount,
    totalSubmitted: numbers.length,
  };
}

/**
 * Records a consent-verified Telegram contact share idempotently.
 * If the number already existed as `not_verified`, upgrades it to `telegram_confirmed`.
 * If `update_id` was already processed, returns `{ duplicateUpdate: true }`.
 */
export function recordTelegramConsentShare(params: {
  updateId: number;
  phoneE164: string;
  campaignCode?: string | null;
}): { duplicateUpdate: boolean; status: 'inserted' | 'upgraded' | 'already_confirmed'; campaignId: string } {
  const db = getDb();
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    const updateInsert = db
      .prepare('INSERT INTO webhook_updates (update_id, processed_at) VALUES (?, ?) ON CONFLICT(update_id) DO NOTHING')
      .run(params.updateId, now);

    if (updateInsert.changes === 0) {
      db.exec('COMMIT');
      return { duplicateUpdate: true, status: 'already_confirmed', campaignId: '' };
    }

    let campaign: { id: string } | undefined;
    if (params.campaignCode) {
      campaign = db
        .prepare('SELECT id FROM campaigns WHERE code = ?')
        .get(params.campaignCode) as { id: string } | undefined;
    }
    if (!campaign) {
      campaign = db
        .prepare("SELECT id FROM campaigns WHERE status = 'collecting' ORDER BY created_at DESC LIMIT 1")
        .get() as { id: string } | undefined;
    }
    if (!campaign) {
      campaign = db.prepare('SELECT id FROM campaigns ORDER BY created_at DESC LIMIT 1').get() as
        | { id: string }
        | undefined;
    }
    if (!campaign) {
      const created = createCampaign('کمپین پیش‌فرض ربات تلگرام', 'DEFAULTBOT');
      campaign = { id: created.id };
    }

    const existing = db
      .prepare('SELECT id, status FROM phone_records WHERE phone_e164 = ?')
      .get(params.phoneE164) as { id: string; status: PhoneVerificationStatus } | undefined;

    let resultStatus: 'inserted' | 'upgraded' | 'already_confirmed' = 'inserted';

    if (!existing) {
      db.prepare(`
        INSERT INTO phone_records (id, phone_e164, campaign_id, status, consent_at, source, created_at)
        VALUES (?, ?, ?, 'telegram_confirmed', ?, 'telegram_contact_share', ?)
      `).run(randomUUID(), params.phoneE164, campaign.id, now, now);
      resultStatus = 'inserted';
    } else if (existing.status === 'not_verified') {
      db.prepare(`
        UPDATE phone_records
        SET status = 'telegram_confirmed', consent_at = ?, source = 'telegram_contact_share', campaign_id = ?
        WHERE id = ?
      `).run(now, campaign.id, existing.id);
      resultStatus = 'upgraded';
    } else {
      resultStatus = 'already_confirmed';
    }

    db.exec('COMMIT');
    return {
      duplicateUpdate: false,
      status: resultStatus,
      campaignId: campaign.id,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function queryPhoneRecords(filters: {
  search?: string;
  status?: 'all' | PhoneVerificationStatus;
  campaignId?: string;
  source?: 'all' | PhoneRecordSource;
  revealFull?: boolean;
  limit?: number;
  offset?: number;
}): { rows: PhoneRecordRow[]; total: number } {
  const db = getDb();
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (filters.status && filters.status !== 'all') {
    clauses.push('p.status = ?');
    params.push(filters.status);
  }
  if (filters.campaignId && filters.campaignId !== 'all') {
    clauses.push('p.campaign_id = ?');
    params.push(filters.campaignId);
  }
  if (filters.source && filters.source !== 'all') {
    clauses.push('p.source = ?');
    params.push(filters.source);
  }
  if (filters.search && filters.search.trim()) {
    clauses.push('(p.phone_e164 LIKE ? OR c.name LIKE ?)');
    const q = `%${filters.search.trim()}%`;
    params.push(q, q);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters.limit ?? 100, 1), 500);
  const offset = Math.max(filters.offset ?? 0, 0);

  const countRow = db
    .prepare(
      `SELECT COUNT(*) as total FROM phone_records p JOIN campaigns c ON c.id = p.campaign_id ${whereSql}`
    )
    .get(...params) as { total: number };

  const rawRows = db
    .prepare(`
      SELECT
        p.id,
        p.phone_e164,
        p.campaign_id,
        c.name AS campaign_name,
        p.status,
        p.consent_at,
        p.source,
        p.created_at
      FROM phone_records p
      JOIN campaigns c ON c.id = p.campaign_id
      ${whereSql}
      ORDER BY COALESCE(p.consent_at, p.created_at) DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as unknown as Array<{
    id: string;
    phone_e164: string;
    campaign_id: string;
    campaign_name: string;
    status: PhoneVerificationStatus;
    consent_at: string | null;
    source: PhoneRecordSource;
    created_at: string;
  }>;

  const rows: PhoneRecordRow[] = rawRows.map((r) => ({
    ...r,
    masked_phone: maskPhoneE164(r.phone_e164),
    phone_e164: filters.revealFull ? r.phone_e164 : maskPhoneE164(r.phone_e164),
  }));

  return { rows, total: countRow.total };
}

export function deletePhoneRecord(id: string): boolean {
  const db = getDb();
  const info = db.prepare('DELETE FROM phone_records WHERE id = ?').run(id);
  return info.changes > 0;
}

export function getConfirmedPhonesForExport(campaignId?: string | null): string[] {
  const db = getDb();
  if (campaignId && campaignId !== 'all') {
    const rows = db
      .prepare(
        "SELECT phone_e164 FROM phone_records WHERE status = 'telegram_confirmed' AND campaign_id = ? ORDER BY consent_at DESC"
      )
      .all(campaignId) as Array<{ phone_e164: string }>;
    return rows.map((r) => r.phone_e164);
  }
  const rows = db
    .prepare(
      "SELECT phone_e164 FROM phone_records WHERE status = 'telegram_confirmed' ORDER BY consent_at DESC"
    )
    .all() as Array<{ phone_e164: string }>;
  return rows.map((r) => r.phone_e164);
}

export function createExportJobRecord(params: {
  campaignId: string | null;
  format: ExportFormat;
  recordCount: number;
}): ExportJobRow {
  const db = getDb();
  const id = randomUUID();
  const now = new Date();
  const expires = new Date(now.getTime() + 15 * 60_000); // 15-minute expiring link

  db.prepare(`
    INSERT INTO export_jobs (id, campaign_id, format, record_count, status, created_at, expires_at)
    VALUES (?, ?, ?, ?, 'ready', ?, ?)
  `).run(id, params.campaignId, params.format, params.recordCount, now.toISOString(), expires.toISOString());

  let campaignName: string | null = null;
  if (params.campaignId) {
    const row = db.prepare('SELECT name FROM campaigns WHERE id = ?').get(params.campaignId) as
      | { name: string }
      | undefined;
    campaignName = row?.name || null;
  }

  return {
    id,
    campaign_id: params.campaignId,
    campaign_name: campaignName,
    format: params.format,
    record_count: params.recordCount,
    status: 'ready',
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
  };
}

export function getExportJob(id: string): ExportJobRow | null {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT e.*, c.name AS campaign_name
      FROM export_jobs e
      LEFT JOIN campaigns c ON c.id = e.campaign_id
      WHERE e.id = ?
    `)
    .get(id) as unknown as ExportJobRow | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("UPDATE export_jobs SET status = 'expired' WHERE id = ?").run(id);
    return { ...row, status: 'expired' };
  }
  return row;
}

export function listExportJobs(): ExportJobRow[] {
  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare("UPDATE export_jobs SET status = 'expired' WHERE expires_at < ? AND status = 'ready'").run(nowIso);

  return db
    .prepare(`
      SELECT e.*, c.name AS campaign_name
      FROM export_jobs e
      LEFT JOIN campaigns c ON c.id = e.campaign_id
      ORDER BY e.created_at DESC
      LIMIT 25
    `)
    .all() as unknown as ExportJobRow[];
}

export function runRetentionCleanup(retentionDays: number): {
  deletedPhoneRecords: number;
  deletedWebhookUpdates: number;
  deletedExportJobs: number;
} {
  const db = getDb();
  const cutoffIso = new Date(Date.now() - retentionDays * 86400_000).toISOString();
  const phonesDel = db.prepare('DELETE FROM phone_records WHERE created_at < ?').run(cutoffIso);
  const webhooksDel = db.prepare('DELETE FROM webhook_updates WHERE processed_at < ?').run(cutoffIso);
  const exportsDel = db.prepare("DELETE FROM export_jobs WHERE expires_at < ?").run(new Date().toISOString());

  return {
    deletedPhoneRecords: Number(phonesDel.changes),
    deletedWebhookUpdates: Number(webhooksDel.changes),
    deletedExportJobs: Number(exportsDel.changes),
  };
}

/**
 * Estimates processing duration strictly for D1 queries and in-memory file export generation.
 * Never estimates customer opt-in response times.
 */
export function estimateQueueAndExportDuration(recordCount: number): {
  estimatedExportMs: number;
  estimatedQueueBatchSeconds: number;
} {
  const estimatedExportMs = Math.max(120, Math.round(recordCount * 0.45));
  const estimatedQueueBatchSeconds = Math.max(1, Math.ceil(recordCount / 2500));
  return { estimatedExportMs, estimatedQueueBatchSeconds };
}

export function getOverviewMetrics() {
  const db = getDb();
  const counts = db
    .prepare(`
      SELECT
        COUNT(*) AS total_records,
        COALESCE(SUM(CASE WHEN status = 'telegram_confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_count,
        COALESCE(SUM(CASE WHEN status = 'not_verified' THEN 1 ELSE 0 END), 0) AS not_verified_count
      FROM phone_records
    `)
    .get() as { total_records: number; confirmed_count: number; not_verified_count: number };

  const campaignCounts = db
    .prepare(`
      SELECT
        COUNT(*) AS total_campaigns,
        COALESCE(SUM(CASE WHEN status = 'collecting' THEN 1 ELSE 0 END), 0) AS active_campaigns,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_campaigns
      FROM campaigns
    `)
    .get() as { total_campaigns: number; active_campaigns: number; completed_campaigns: number };

  const recentConfirmed = queryPhoneRecords({
    status: 'telegram_confirmed',
    revealFull: false,
    limit: 6,
  }).rows;

  const est = estimateQueueAndExportDuration(counts.confirmed_count);

  return {
    ...counts,
    ...campaignCounts,
    recentConfirmed,
    queueEstimate: est,
  };
}

export function getAppSettingsView(originUrl: string): AppSettingsView {
  const botUsername = getSetting('bot_username') || 'OptInVerifyBot';
  const storedBotToken = getSetting('telegram_bot_token') || process.env.TELEGRAM_BOT_TOKEN || '';
  const storedWebhookSecret =
    getSetting('telegram_webhook_secret') || process.env.TELEGRAM_WEBHOOK_SECRET || '';
  const adminChatId = getSetting('admin_chat_id') || process.env.TELEGRAM_ADMIN_CHAT_ID || '';
  const retentionDays = Number.parseInt(getSetting('retention_days') || '90', 10) || 90;
  const adminHash = getSetting('admin_password_hash');
  const envPasscodeActive = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());

  const cleanOrigin = originUrl.replace(/\/$/, '');
  const webhookUrlPreview = `${cleanOrigin}/api/webhook/telegram/${storedWebhookSecret ? '[SECRET_CONFIGURED]' : '<WEBHOOK_SECRET>'}`;

  return {
    botUsername,
    hasBotToken: Boolean(storedBotToken.trim()),
    hasWebhookSecret: Boolean(storedWebhookSecret.trim()),
    adminChatId,
    retentionDays,
    adminClaimed: Boolean(adminHash),
    envPasscodeActive,
    webhookUrlPreview,
  };
}
