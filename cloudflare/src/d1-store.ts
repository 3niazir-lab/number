/// <reference path="./cloudflare-types.d.ts" />
import { maskPhoneE164, normalizeToE164 } from '../../lib/phone';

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

export interface WorkerSecretEnv {
  ADMIN_PASSCODE?: string;
  SESSION_SECRET?: string;
  BOT_USERNAME?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_ADMIN_CHAT_ID?: string;
}

export async function getSetting(db: D1Database, key: string): Promise<string | null> {
  const row = await db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .bind(key)
    .first<{ value: string }>();
  return row ? row.value : null;
}

export async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(`
      INSERT INTO app_settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `)
    .bind(key, value, now)
    .run();
}

export async function getOrCreateSigningSecret(
  db: D1Database,
  envSessionSecret?: string
): Promise<string> {
  if (envSessionSecret && envSessionSecret.trim().length > 0) {
    return envSessionSecret.trim();
  }
  const existing = await getSetting(db, 'worker_session_secret');
  if (existing && existing.trim().length >= 32) {
    return existing.trim();
  }
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  let hex = '';
  for (let i = 0; i < raw.length; i++) {
    hex += raw[i].toString(16).padStart(2, '0');
  }
  await setSetting(db, 'worker_session_secret', hex);
  return hex;
}

async function ensureD1Schema(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('draft', 'collecting', 'completed', 'cancelled')),
        created_at TEXT NOT NULL,
        completed_at TEXT
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS phone_records (
        id TEXT PRIMARY KEY,
        phone_e164 TEXT NOT NULL UNIQUE,
        campaign_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('telegram_confirmed', 'not_verified')),
        consent_at TEXT,
        source TEXT NOT NULL CHECK (source IN ('telegram_contact_share', 'range_builder', 'excel_import')),
        created_at TEXT NOT NULL,
        FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
      )
    `),
    db.prepare(
      'CREATE INDEX IF NOT EXISTS idx_phone_records_campaign_status ON phone_records (campaign_id, status)'
    ),
    db.prepare(
      'CREATE INDEX IF NOT EXISTS idx_phone_records_status_created ON phone_records (status, created_at DESC)'
    ),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS webhook_updates (
        update_id INTEGER PRIMARY KEY,
        processed_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS export_jobs (
        id TEXT PRIMARY KEY,
        campaign_id TEXT,
        format TEXT NOT NULL CHECK (format IN ('xlsx', 'csv', 'txt', 'report_csv')),
        record_count INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('ready', 'expired')),
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `),
  ]);
}

export async function ensureD1Seeded(db: D1Database): Promise<void> {
  let seeded: string | null = null;
  try {
    seeded = await getSetting(db, 'demo_seeded');
  } catch {
    await ensureD1Schema(db);
    seeded = await getSetting(db, 'demo_seeded');
  }
  if (seeded === '1') return;

  const existingCampaigns = await db
    .prepare('SELECT COUNT(*) as cnt FROM campaigns')
    .first<{ cnt: number }>();

  if ((existingCampaigns?.cnt ?? 0) > 0) {
    await setSetting(db, 'demo_seeded', '1');
    return;
  }

  const now = new Date();
  const isoAgo = (hours: number) => new Date(now.getTime() - hours * 3600_000).toISOString();
  const ts = now.toISOString();

  const camp1 = crypto.randomUUID();
  const camp2 = crypto.randomUUID();
  const camp3 = crypto.randomUUID();

  const statements: D1PreparedStatement[] = [
    db
      .prepare('INSERT INTO campaigns (id, code, name, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(camp1, 'SPRING1405', 'تأیید رضایت باشگاه مشتریان بهار', 'collecting', isoAgo(72), null),
    db
      .prepare('INSERT INTO campaigns (id, code, name, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(camp2, 'VIPCLUB01', 'فراخوان عضویت کانال ویژه مشتریان', 'collecting', isoAgo(36), null),
    db
      .prepare('INSERT INTO campaigns (id, code, name, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(camp3, 'AUTUMN04', 'به‌روزرسانی شماره‌های تأییدشده پاییز', 'completed', isoAgo(240), isoAgo(120)),
  ];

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

  for (const [phone, cid, recTs, src] of confirmedSeeds) {
    statements.push(
      db
        .prepare(`
          INSERT INTO phone_records (id, phone_e164, campaign_id, status, consent_at, source, created_at)
          VALUES (?, ?, ?, 'telegram_confirmed', ?, ?, ?)
          ON CONFLICT(phone_e164) DO NOTHING
        `)
        .bind(crypto.randomUUID(), phone, cid, recTs, src, recTs)
    );
  }

  const pendingSeeds = [
    ['+989120001001', camp1, isoAgo(70), 'range_builder'],
    ['+989120001002', camp1, isoAgo(70), 'range_builder'],
    ['+989120001003', camp1, isoAgo(70), 'range_builder'],
    ['+989124007710', camp1, isoAgo(60), 'excel_import'],
    ['+989354007711', camp1, isoAgo(60), 'excel_import'],
    ['+989194007712', camp2, isoAgo(30), 'excel_import'],
  ] as const;

  for (const [phone, cid, recTs, src] of pendingSeeds) {
    statements.push(
      db
        .prepare(`
          INSERT INTO phone_records (id, phone_e164, campaign_id, status, consent_at, source, created_at)
          VALUES (?, ?, ?, 'not_verified', NULL, ?, ?)
          ON CONFLICT(phone_e164) DO NOTHING
        `)
        .bind(crypto.randomUUID(), phone, cid, src, recTs)
    );
  }

  statements.push(
    db
      .prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING')
      .bind('bot_username', 'OptInVerifyBot', ts),
    db
      .prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING')
      .bind('admin_chat_id', '', ts),
    db
      .prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING')
      .bind('retention_days', '90', ts),
    db
      .prepare('INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
      .bind('demo_seeded', '1', ts)
  );

  await db.batch(statements);
}

export async function listCampaigns(db: D1Database): Promise<CampaignRow[]> {
  const res = await db
    .prepare(`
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
    `)
    .all<CampaignRow>();

  return res.results || [];
}

export async function createCampaign(
  db: D1Database,
  name: string,
  customCode?: string
): Promise<CampaignRow> {
  const id = crypto.randomUUID();
  const cleanCode =
    (customCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '') ||
    `CMP${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const now = new Date().toISOString();
  await db
    .prepare(
      'INSERT INTO campaigns (id, code, name, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(id, cleanCode, name.trim(), 'collecting', now, null)
    .run();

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

export async function updateCampaignStatus(
  db: D1Database,
  id: string,
  status: CampaignStatus
): Promise<CampaignRow | null> {
  const completedAt = status === 'completed' ? new Date().toISOString() : null;
  const info = await db
    .prepare('UPDATE campaigns SET status = ?, completed_at = ? WHERE id = ?')
    .bind(status, completedAt, id)
    .run();

  if ((info.meta.changes ?? 0) === 0) return null;
  const all = await listCampaigns(db);
  return all.find((c) => c.id === id) || null;
}

export async function deleteCampaignAndRecords(db: D1Database, id: string): Promise<boolean> {
  // Explicitly delete child phone records too in case foreign_keys pragma is off
  await db.prepare('DELETE FROM phone_records WHERE campaign_id = ?').bind(id).run();
  const info = await db.prepare('DELETE FROM campaigns WHERE id = ?').bind(id).run();
  return (info.meta.changes ?? 0) > 0;
}

export async function insertPendingNumbersBatch(
  db: D1Database,
  campaignId: string,
  numbers: string[],
  source: 'range_builder' | 'excel_import'
): Promise<{ insertedCount: number; duplicateSkippedCount: number; totalSubmitted: number }> {
  if (numbers.length === 0) {
    return { insertedCount: 0, duplicateSkippedCount: 0, totalSubmitted: 0 };
  }

  const now = new Date().toISOString();
  // 5 bound params per row -> 18 rows = 90 params (safely under SQLite/D1 100-param limit per statement)
  const ROWS_PER_STMT = 18;
  const STMTS_PER_BATCH = 25;

  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < numbers.length; i += ROWS_PER_STMT) {
    const slice = numbers.slice(i, i + ROWS_PER_STMT);
    const placeholders = slice.map(() => "(?, ?, ?, 'not_verified', NULL, ?, ?)").join(', ');
    const bindings: string[] = [];
    for (const phone of slice) {
      bindings.push(crypto.randomUUID(), phone, campaignId, source, now);
    }
    stmts.push(
      db
        .prepare(
          `INSERT INTO phone_records (id, phone_e164, campaign_id, status, consent_at, source, created_at) VALUES ${placeholders} ON CONFLICT(phone_e164) DO NOTHING`
        )
        .bind(...bindings)
    );
  }

  let insertedCount = 0;
  for (let i = 0; i < stmts.length; i += STMTS_PER_BATCH) {
    const chunk = stmts.slice(i, i + STMTS_PER_BATCH);
    const results = await db.batch(chunk);
    for (const r of results) {
      insertedCount += r.meta.changes ?? 0;
    }
  }

  return {
    insertedCount,
    duplicateSkippedCount: numbers.length - insertedCount,
    totalSubmitted: numbers.length,
  };
}

export async function recordTelegramConsentShare(
  db: D1Database,
  params: {
    updateId: number;
    phoneE164: string;
    campaignCode?: string | null;
  }
): Promise<{
  duplicateUpdate: boolean;
  status: 'inserted' | 'upgraded' | 'already_confirmed';
  campaignId: string;
}> {
  const now = new Date().toISOString();
  const updateInsert = await db
    .prepare(
      'INSERT INTO webhook_updates (update_id, processed_at) VALUES (?, ?) ON CONFLICT(update_id) DO NOTHING'
    )
    .bind(params.updateId, now)
    .run();

  if ((updateInsert.meta.changes ?? 0) === 0) {
    return { duplicateUpdate: true, status: 'already_confirmed', campaignId: '' };
  }

  let campaign: { id: string } | null = null;
  if (params.campaignCode) {
    campaign = await db
      .prepare('SELECT id FROM campaigns WHERE code = ?')
      .bind(params.campaignCode)
      .first<{ id: string }>();
  }
  if (!campaign) {
    campaign = await db
      .prepare("SELECT id FROM campaigns WHERE status = 'collecting' ORDER BY created_at DESC LIMIT 1")
      .first<{ id: string }>();
  }
  if (!campaign) {
    campaign = await db
      .prepare('SELECT id FROM campaigns ORDER BY created_at DESC LIMIT 1')
      .first<{ id: string }>();
  }
  if (!campaign) {
    const created = await createCampaign(db, 'کمپین پیش‌فرض ربات تلگرام', 'DEFAULTBOT');
    campaign = { id: created.id };
  }

  const existing = await db
    .prepare('SELECT id, status FROM phone_records WHERE phone_e164 = ?')
    .bind(params.phoneE164)
    .first<{ id: string; status: PhoneVerificationStatus }>();

  let resultStatus: 'inserted' | 'upgraded' | 'already_confirmed' = 'inserted';

  if (!existing) {
    await db
      .prepare(`
        INSERT INTO phone_records (id, phone_e164, campaign_id, status, consent_at, source, created_at)
        VALUES (?, ?, ?, 'telegram_confirmed', ?, 'telegram_contact_share', ?)
      `)
      .bind(crypto.randomUUID(), params.phoneE164, campaign.id, now, now)
      .run();
    resultStatus = 'inserted';
  } else if (existing.status === 'not_verified') {
    await db
      .prepare(`
        UPDATE phone_records
        SET status = 'telegram_confirmed', consent_at = ?, source = 'telegram_contact_share', campaign_id = ?
        WHERE id = ?
      `)
      .bind(now, campaign.id, existing.id)
      .run();
    resultStatus = 'upgraded';
  } else {
    resultStatus = 'already_confirmed';
  }

  return {
    duplicateUpdate: false,
    status: resultStatus,
    campaignId: campaign.id,
  };
}

export async function queryPhoneRecords(
  db: D1Database,
  filters: {
    search?: string;
    status?: 'all' | PhoneVerificationStatus;
    campaignId?: string;
    source?: 'all' | PhoneRecordSource;
    revealFull?: boolean;
    limit?: number;
    offset?: number;
  }
): Promise<{ rows: PhoneRecordRow[]; total: number }> {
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

  const countRow = await db
    .prepare(`SELECT COUNT(*) as total FROM phone_records p JOIN campaigns c ON c.id = p.campaign_id ${whereSql}`)
    .bind(...params)
    .first<{ total: number }>();

  const rawRes = await db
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
    .bind(...params, limit, offset)
    .all<{
      id: string;
      phone_e164: string;
      campaign_id: string;
      campaign_name: string;
      status: PhoneVerificationStatus;
      consent_at: string | null;
      source: PhoneRecordSource;
      created_at: string;
    }>();

  const rows: PhoneRecordRow[] = (rawRes.results || []).map((r) => ({
    ...r,
    masked_phone: maskPhoneE164(r.phone_e164),
    phone_e164: filters.revealFull ? r.phone_e164 : maskPhoneE164(r.phone_e164),
  }));

  return { rows, total: countRow?.total ?? 0 };
}

export async function deletePhoneRecord(db: D1Database, id: string): Promise<boolean> {
  const info = await db.prepare('DELETE FROM phone_records WHERE id = ?').bind(id).run();
  return (info.meta.changes ?? 0) > 0;
}

export async function auditPhoneRecords(
  db: D1Database,
  campaignId?: string | null
): Promise<{
  totalScanned: number;
  validE164Count: number;
  invalidE164Count: number;
  duplicateCount: number;
  confirmedCount: number;
  notVerifiedCount: number;
}> {
  const res =
    campaignId && campaignId !== 'all'
      ? await db
          .prepare('SELECT phone_e164, status FROM phone_records WHERE campaign_id = ?')
          .bind(campaignId)
          .all<{ phone_e164: string; status: string }>()
      : await db
          .prepare('SELECT phone_e164, status FROM phone_records')
          .all<{ phone_e164: string; status: string }>();

  const rows = res.results || [];
  let validE164Count = 0;
  let invalidE164Count = 0;
  let confirmedCount = 0;
  let notVerifiedCount = 0;
  const seen = new Set<string>();
  let duplicateCount = 0;

  for (const row of rows) {
    const norm = normalizeToE164(row.phone_e164);
    if (norm && norm === row.phone_e164) {
      validE164Count++;
    } else {
      invalidE164Count++;
    }

    if (seen.has(row.phone_e164)) {
      duplicateCount++;
    } else {
      seen.add(row.phone_e164);
    }

    if (row.status === 'telegram_confirmed') {
      confirmedCount++;
    } else {
      notVerifiedCount++;
    }
  }

  return {
    totalScanned: rows.length,
    validE164Count,
    invalidE164Count,
    duplicateCount,
    confirmedCount,
    notVerifiedCount,
  };
}

export async function getConfirmedPhonesForExport(
  db: D1Database,
  campaignId?: string | null
): Promise<string[]> {
  if (campaignId && campaignId !== 'all') {
    const res = await db
      .prepare(
        "SELECT phone_e164 FROM phone_records WHERE status = 'telegram_confirmed' AND campaign_id = ? ORDER BY consent_at DESC"
      )
      .bind(campaignId)
      .all<{ phone_e164: string }>();
    return (res.results || []).map((r) => r.phone_e164);
  }
  const res = await db
    .prepare(
      "SELECT phone_e164 FROM phone_records WHERE status = 'telegram_confirmed' ORDER BY consent_at DESC"
    )
    .all<{ phone_e164: string }>();
  return (res.results || []).map((r) => r.phone_e164);
}

export async function createExportJobRecord(
  db: D1Database,
  params: {
    campaignId: string | null;
    format: ExportFormat;
    recordCount: number;
  }
): Promise<ExportJobRow> {
  const id = crypto.randomUUID();
  const now = new Date();
  const expires = new Date(now.getTime() + 15 * 60_000);

  await db
    .prepare(`
      INSERT INTO export_jobs (id, campaign_id, format, record_count, status, created_at, expires_at)
      VALUES (?, ?, ?, ?, 'ready', ?, ?)
    `)
    .bind(
      id,
      params.campaignId,
      params.format,
      params.recordCount,
      now.toISOString(),
      expires.toISOString()
    )
    .run();

  let campaignName: string | null = null;
  if (params.campaignId) {
    const row = await db
      .prepare('SELECT name FROM campaigns WHERE id = ?')
      .bind(params.campaignId)
      .first<{ name: string }>();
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

export async function getExportJob(db: D1Database, id: string): Promise<ExportJobRow | null> {
  const row = await db
    .prepare(`
      SELECT e.*, c.name AS campaign_name
      FROM export_jobs e
      LEFT JOIN campaigns c ON c.id = e.campaign_id
      WHERE e.id = ?
    `)
    .bind(id)
    .first<ExportJobRow>();

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.prepare("UPDATE export_jobs SET status = 'expired' WHERE id = ?").bind(id).run();
    return { ...row, status: 'expired' };
  }
  return row;
}

export async function listExportJobs(db: D1Database): Promise<ExportJobRow[]> {
  const nowIso = new Date().toISOString();
  await db
    .prepare("UPDATE export_jobs SET status = 'expired' WHERE expires_at < ? AND status = 'ready'")
    .bind(nowIso)
    .run();

  const res = await db
    .prepare(`
      SELECT e.*, c.name AS campaign_name
      FROM export_jobs e
      LEFT JOIN campaigns c ON c.id = e.campaign_id
      ORDER BY e.created_at DESC
      LIMIT 25
    `)
    .all<ExportJobRow>();

  return res.results || [];
}

export async function runRetentionCleanup(
  db: D1Database,
  retentionDays: number
): Promise<{
  deletedPhoneRecords: number;
  deletedWebhookUpdates: number;
  deletedExportJobs: number;
}> {
  const cutoffIso = new Date(Date.now() - retentionDays * 86400_000).toISOString();
  const phonesDel = await db
    .prepare('DELETE FROM phone_records WHERE created_at < ?')
    .bind(cutoffIso)
    .run();
  const webhooksDel = await db
    .prepare('DELETE FROM webhook_updates WHERE processed_at < ?')
    .bind(cutoffIso)
    .run();
  const exportsDel = await db
    .prepare('DELETE FROM export_jobs WHERE expires_at < ?')
    .bind(new Date().toISOString())
    .run();

  return {
    deletedPhoneRecords: Number(phonesDel.meta.changes ?? 0),
    deletedWebhookUpdates: Number(webhooksDel.meta.changes ?? 0),
    deletedExportJobs: Number(exportsDel.meta.changes ?? 0),
  };
}

export function estimateExportDuration(recordCount: number): {
  estimatedExportMs: number;
  estimatedQueueBatchSeconds: number;
} {
  const estimatedExportMs = Math.max(120, Math.round(recordCount * 0.45));
  const estimatedQueueBatchSeconds = Math.max(1, Math.ceil(recordCount / 2500));
  return { estimatedExportMs, estimatedQueueBatchSeconds };
}

export async function getOverviewMetrics(db: D1Database) {
  const counts = (await db
    .prepare(`
      SELECT
        COUNT(*) AS total_records,
        COALESCE(SUM(CASE WHEN status = 'telegram_confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_count,
        COALESCE(SUM(CASE WHEN status = 'not_verified' THEN 1 ELSE 0 END), 0) AS not_verified_count
      FROM phone_records
    `)
    .first<{ total_records: number; confirmed_count: number; not_verified_count: number }>()) || {
    total_records: 0,
    confirmed_count: 0,
    not_verified_count: 0,
  };

  const campaignCounts = (await db
    .prepare(`
      SELECT
        COUNT(*) AS total_campaigns,
        COALESCE(SUM(CASE WHEN status = 'collecting' THEN 1 ELSE 0 END), 0) AS active_campaigns,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_campaigns
      FROM campaigns
    `)
    .first<{ total_campaigns: number; active_campaigns: number; completed_campaigns: number }>()) || {
    total_campaigns: 0,
    active_campaigns: 0,
    completed_campaigns: 0,
  };

  const recentConfirmed = (
    await queryPhoneRecords(db, {
      status: 'telegram_confirmed',
      revealFull: false,
      limit: 6,
    })
  ).rows;

  return {
    ...counts,
    ...campaignCounts,
    recentConfirmed,
    queueEstimate: estimateExportDuration(counts.confirmed_count),
  };
}

export async function getAppSettingsView(
  db: D1Database,
  originUrl: string,
  env: WorkerSecretEnv
): Promise<AppSettingsView> {
  const botUsername =
    (await getSetting(db, 'bot_username')) || env.BOT_USERNAME?.trim() || 'OptInVerifyBot';
  const storedBotToken =
    (await getSetting(db, 'telegram_bot_token')) || env.TELEGRAM_BOT_TOKEN || '';
  const storedWebhookSecret =
    (await getSetting(db, 'telegram_webhook_secret')) || env.TELEGRAM_WEBHOOK_SECRET || '';
  const adminChatId =
    (await getSetting(db, 'admin_chat_id')) || env.TELEGRAM_ADMIN_CHAT_ID || '';
  const retentionDays =
    Number.parseInt((await getSetting(db, 'retention_days')) || '90', 10) || 90;
  const adminHash = await getSetting(db, 'admin_password_hash');
  const envPasscodeActive = Boolean(env.ADMIN_PASSCODE && env.ADMIN_PASSCODE.trim());

  const cleanOrigin = originUrl.replace(/\/$/, '');
  const webhookUrlPreview = `${cleanOrigin}/api/webhook/telegram/${storedWebhookSecret.trim() ? '[SECRET_CONFIGURED]' : '<WEBHOOK_SECRET>'}`;

  return {
    botUsername,
    hasBotToken: Boolean(storedBotToken.trim()),
    hasWebhookSecret: Boolean(storedWebhookSecret.trim()),
    adminChatId: adminChatId.trim(),
    retentionDays,
    adminClaimed: Boolean(adminHash),
    envPasscodeActive,
    webhookUrlPreview,
  };
}
