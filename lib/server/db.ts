import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  Campaign,
  CampaignStatus,
  ExportFormat,
  ExportJob,
  PhoneVerificationStatus,
  RecordSource,
  SystemSettings,
  VerifiedNumberRecord,
} from '@/lib/domain/types';

let dbInstance: DatabaseSync | null = null;

function resolveDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim() || './data/optin.db';
  return path.resolve(process.cwd(), configured);
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbPath = resolveDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  initializeSchema(db);
  seedDemoDataIfEmpty(db);

  dbInstance = db;
  return db;
}

/**
 * Allows unit tests to initialize an isolated in-memory or temporary SQLite database.
 */
export function createIsolatedTestDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  initializeSchema(db);
  return db;
}

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'collecting',
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS verified_numbers (
      id TEXT PRIMARY KEY,
      phone_e164 TEXT NOT NULL UNIQUE,
      campaign_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'not_verified',
      consent_at TEXT,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_verified_numbers_campaign ON verified_numbers(campaign_id);
    CREATE INDEX IF NOT EXISTS idx_verified_numbers_status ON verified_numbers(status);
    CREATE INDEX IF NOT EXISTS idx_verified_numbers_created ON verified_numbers(created_at DESC);

    CREATE TABLE IF NOT EXISTS webhook_updates (
      update_id INTEGER PRIMARY KEY,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS export_jobs (
      id TEXT PRIMARY KEY,
      campaign_id TEXT,
      format TEXT NOT NULL,
      status TEXT NOT NULL,
      record_count INTEGER NOT NULL DEFAULT 0,
      r2_object_key TEXT,
      download_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_auth (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);

  // Ensure default operational settings exist (no secrets stored here)
  const insertSetting = db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING'
  );
  insertSetting.run('bot_username', process.env.TELEGRAM_BOT_USERNAME || 'OptInVerifyBot');
  insertSetting.run('admin_chat_id', process.env.TELEGRAM_ADMIN_CHAT_ID || '');
  insertSetting.run('retention_days', '90');
  insertSetting.run('notify_on_complete', 'true');
  insertSetting.run('webhook_secret_path', 'tg_hook_' + crypto.createHash('sha256').update(process.env.APP_URL || 'local').digest('hex').slice(0, 12));
}

function seedDemoDataIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM campaigns').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = Date.now();
  const c1Id = crypto.randomUUID();
  const c2Id = crypto.randomUUID();
  const c3Id = crypto.randomUUID();

  const insertCampaign = db.prepare(
    'INSERT INTO campaigns (id, code, name, status, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertCampaign.run(
    c1Id,
    'WINTER_VIP_01',
    'تایید شماره مشتریان باشگاه مشتریان زمستان',
    'collecting',
    new Date(now - 5 * 86400_000).toISOString(),
    null
  );
  insertCampaign.run(
    c2Id,
    'SUPPORT_OPTIN_02',
    'اطلاع‌رسانی وضعیت سفارش و پشتیبانی تلگرام',
    'collecting',
    new Date(now - 2 * 86400_000).toISOString(),
    null
  );
  insertCampaign.run(
    c3Id,
    'AUTUMN_CLOSE_03',
    'کمپین رضایت‌سنجی پاییز',
    'completed',
    new Date(now - 14 * 86400_000).toISOString(),
    new Date(now - 7 * 86400_000).toISOString()
  );

  const insertNum = db.prepare(
    `INSERT INTO verified_numbers (id, phone_e164, campaign_id, status, consent_at, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(phone_e164) DO NOTHING`
  );

  const confirmedSamples = [
    { phone: '+989121048821', cid: c1Id, minsAgo: 18 },
    { phone: '+989123390412', cid: c1Id, minsAgo: 45 },
    { phone: '+989357712094', cid: c1Id, minsAgo: 130 },
    { phone: '+989194408815', cid: c1Id, minsAgo: 310 },
    { phone: '+989105527319', cid: c2Id, minsAgo: 65 },
    { phone: '+989368841203', cid: c2Id, minsAgo: 210 },
    { phone: '+989126619044', cid: c3Id, minsAgo: 10200 },
    { phone: '+989389912340', cid: c3Id, minsAgo: 11400 },
  ];

  for (const s of confirmedSamples) {
    const ts = new Date(now - s.minsAgo * 60_000).toISOString();
    insertNum.run(
      crypto.randomUUID(),
      s.phone,
      s.cid,
      'telegram_confirmed',
      ts,
      'telegram_contact_share',
      ts
    );
  }

  const pendingSamples = [
    { phone: '+989128801122', cid: c1Id, minsAgo: 500 },
    { phone: '+989352204411', cid: c1Id, minsAgo: 500 },
    { phone: '+989197703322', cid: c2Id, minsAgo: 720 },
    { phone: '+989103305544', cid: c2Id, minsAgo: 720 },
  ];

  for (const p of pendingSamples) {
    const ts = new Date(now - p.minsAgo * 60_000).toISOString();
    insertNum.run(
      crypto.randomUUID(),
      p.phone,
      p.cid,
      'not_verified',
      null,
      'excel_import',
      ts
    );
  }
}

export function listCampaigns(db: DatabaseSync): Campaign[] {
  const rows = db
    .prepare(
      `SELECT
        c.id,
        c.code,
        c.name,
        c.status,
        c.created_at,
        c.completed_at,
        SUM(CASE WHEN v.status = 'telegram_confirmed' THEN 1 ELSE 0 END) AS confirmed_count,
        SUM(CASE WHEN v.status = 'not_verified' THEN 1 ELSE 0 END) AS not_verified_count,
        COUNT(v.id) AS total_count
      FROM campaigns c
      LEFT JOIN verified_numbers v ON v.campaign_id = c.id
      GROUP BY c.id
      ORDER BY c.created_at DESC`
    )
    .all() as Array<{
    id: string;
    code: string;
    name: string;
    status: CampaignStatus;
    created_at: string;
    completed_at: string | null;
    confirmed_count: number | null;
    not_verified_count: number | null;
    total_count: number | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    status: r.status,
    created_at: r.created_at,
    completed_at: r.completed_at,
    confirmed_count: Number(r.confirmed_count ?? 0),
    not_verified_count: Number(r.not_verified_count ?? 0),
    total_count: Number(r.total_count ?? 0),
  }));
}

export function createCampaign(
  db: DatabaseSync,
  name: string,
  code?: string
): Campaign {
  const id = crypto.randomUUID();
  const cleanName = name.trim();
  const cleanCode =
    code?.trim().replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() ||
    `CMP_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO campaigns (id, code, name, status, created_at, completed_at)
     VALUES (?, ?, ?, 'collecting', ?, NULL)`
  ).run(id, cleanCode, cleanName, now);

  return {
    id,
    code: cleanCode,
    name: cleanName,
    status: 'collecting',
    created_at: now,
    completed_at: null,
    confirmed_count: 0,
    not_verified_count: 0,
    total_count: 0,
  };
}

export function updateCampaignStatus(
  db: DatabaseSync,
  id: string,
  status: CampaignStatus
): boolean {
  const completedAt = status === 'completed' ? new Date().toISOString() : null;
  const info = db
    .prepare(
      `UPDATE campaigns
       SET status = ?,
           completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END
       WHERE id = ?`
    )
    .run(status, status, completedAt, id);

  return info.changes > 0;
}

export function deleteCampaign(db: DatabaseSync, id: string): boolean {
  const info = db.prepare('DELETE FROM campaigns WHERE id = ?').run(id);
  return info.changes > 0;
}

export function recordTelegramOptIn(
  db: DatabaseSync,
  params: {
    updateId: number;
    phoneE164: string;
    campaignCode: string | null;
  }
): { status: 'recorded' | 'upgraded' | 'duplicate_update' | 'no_active_campaign'; campaignId?: string } {
  // 1. Idempotency check on Telegram update_id
  const existingUpdate = db
    .prepare('SELECT update_id FROM webhook_updates WHERE update_id = ?')
    .get(params.updateId);

  if (existingUpdate) {
    return { status: 'duplicate_update' };
  }

  // 2. Resolve target campaign (matching code or most recent collecting campaign)
  let campaign: { id: string; status: string } | undefined;
  if (params.campaignCode) {
    campaign = db
      .prepare('SELECT id, status FROM campaigns WHERE code = ?')
      .get(params.campaignCode) as { id: string; status: string } | undefined;
  }
  if (!campaign) {
    campaign = db
      .prepare(
        "SELECT id, status FROM campaigns WHERE status = 'collecting' ORDER BY created_at DESC LIMIT 1"
      )
      .get() as { id: string; status: string } | undefined;
  }

  if (!campaign) {
    return { status: 'no_active_campaign' };
  }

  const now = new Date().toISOString();

  // Record update_id first
  db.prepare(
    'INSERT INTO webhook_updates (update_id, processed_at) VALUES (?, ?) ON CONFLICT(update_id) DO NOTHING'
  ).run(params.updateId, now);

  // Check if number already exists (e.g. from an earlier Excel import as not_verified)
  const existingNum = db
    .prepare('SELECT id, status FROM verified_numbers WHERE phone_e164 = ?')
    .get(params.phoneE164) as { id: string; status: string } | undefined;

  if (existingNum) {
    if (existingNum.status !== 'telegram_confirmed') {
      db.prepare(
        `UPDATE verified_numbers
         SET status = 'telegram_confirmed',
             consent_at = ?,
             source = 'telegram_contact_share',
             campaign_id = ?
         WHERE id = ?`
      ).run(now, campaign.id, existingNum.id);
      return { status: 'upgraded', campaignId: campaign.id };
    }
    return { status: 'recorded', campaignId: campaign.id };
  }

  db.prepare(
    `INSERT INTO verified_numbers (id, phone_e164, campaign_id, status, consent_at, source, created_at)
     VALUES (?, ?, ?, 'telegram_confirmed', ?, 'telegram_contact_share', ?)
     ON CONFLICT(phone_e164) DO NOTHING`
  ).run(crypto.randomUUID(), params.phoneE164, campaign.id, now, now);

  return { status: 'recorded', campaignId: campaign.id };
}

export function importNotVerifiedBatch(
  db: DatabaseSync,
  params: {
    campaignId: string;
    phonesE164: string[];
    source: Extract<RecordSource, 'excel_import' | 'csv_import' | 'range_generator'>;
  }
): { insertedCount: number; alreadyExistsCount: number } {
  const now = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO verified_numbers (id, phone_e164, campaign_id, status, consent_at, source, created_at)
     VALUES (?, ?, ?, 'not_verified', NULL, ?, ?)
     ON CONFLICT(phone_e164) DO NOTHING`
  );

  let insertedCount = 0;
  let alreadyExistsCount = 0;

  db.exec('BEGIN');
  try {
    for (const phone of params.phonesE164) {
      const res = stmt.run(
        crypto.randomUUID(),
        phone,
        params.campaignId,
        params.source,
        now
      );
      if (res.changes > 0) {
        insertedCount += 1;
      } else {
        alreadyExistsCount += 1;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { insertedCount, alreadyExistsCount };
}

export function listVerifiedNumbers(
  db: DatabaseSync,
  filters: {
    search?: string;
    status?: PhoneVerificationStatus | 'all';
    campaignId?: string;
    limit?: number;
    offset?: number;
  }
): { items: VerifiedNumberRecord[]; total: number } {
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (filters.status && filters.status !== 'all') {
    clauses.push('v.status = ?');
    args.push(filters.status);
  }
  if (filters.campaignId && filters.campaignId !== 'all') {
    clauses.push('v.campaign_id = ?');
    args.push(filters.campaignId);
  }
  if (filters.search && filters.search.trim().length > 0) {
    clauses.push('v.phone_e164 LIKE ?');
    args.push(`%${filters.search.trim()}%`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(200, Math.max(1, filters.limit ?? 50));
  const offset = Math.max(0, filters.offset ?? 0);

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM verified_numbers v ${where}`)
    .get(...args) as { cnt: number };

  const rows = db
    .prepare(
      `SELECT
        v.id,
        v.phone_e164,
        v.campaign_id,
        c.name AS campaign_name,
        c.code AS campaign_code,
        v.status,
        v.consent_at,
        v.source,
        v.created_at
      FROM verified_numbers v
      JOIN campaigns c ON c.id = v.campaign_id
      ${where}
      ORDER BY v.created_at DESC
      LIMIT ? OFFSET ?`
    )
    .all(...args, limit, offset) as unknown as VerifiedNumberRecord[];

  return {
    items: rows,
    total: Number(countRow.cnt ?? 0),
  };
}

export function deleteVerifiedNumber(db: DatabaseSync, id: string): boolean {
  const info = db.prepare('DELETE FROM verified_numbers WHERE id = ?').run(id);
  return info.changes > 0;
}

export function getConfirmedNumbersForExport(
  db: DatabaseSync,
  campaignId?: string | null
): Array<{ phone_e164: string; status: PhoneVerificationStatus }> {
  if (campaignId && campaignId !== 'all') {
    return db
      .prepare(
        `SELECT phone_e164, status
         FROM verified_numbers
         WHERE status = 'telegram_confirmed' AND campaign_id = ?
         ORDER BY consent_at DESC`
      )
      .all(campaignId) as unknown as Array<{
      phone_e164: string;
      status: PhoneVerificationStatus;
    }>;
  }
  return db
    .prepare(
      `SELECT phone_e164, status
       FROM verified_numbers
       WHERE status = 'telegram_confirmed'
       ORDER BY consent_at DESC`
    )
    .all() as unknown as Array<{
    phone_e164: string;
    status: PhoneVerificationStatus;
  }>;
}

export function createExportJobRecord(
  db: DatabaseSync,
  params: {
    id: string;
    campaignId: string | null;
    format: ExportFormat;
    recordCount: number;
    r2ObjectKey: string;
    downloadToken: string;
    expiresAt: string;
  }
): ExportJob {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO export_jobs (id, campaign_id, format, status, record_count, r2_object_key, download_token, expires_at, created_at)
     VALUES (?, ?, ?, 'ready', ?, ?, ?, ?, ?)`
  ).run(
    params.id,
    params.campaignId,
    params.format,
    params.recordCount,
    params.r2ObjectKey,
    params.downloadToken,
    params.expiresAt,
    now
  );

  return {
    id: params.id,
    campaign_id: params.campaignId,
    format: params.format,
    status: 'ready',
    record_count: params.recordCount,
    r2_object_key: params.r2ObjectKey,
    download_token: params.downloadToken,
    expires_at: params.expiresAt,
    created_at: now,
  };
}

export function listExportJobs(db: DatabaseSync): ExportJob[] {
  return db
    .prepare(
      `SELECT
        e.id,
        e.campaign_id,
        c.name AS campaign_name,
        e.format,
        e.status,
        e.record_count,
        e.r2_object_key,
        e.download_token,
        e.expires_at,
        e.created_at
      FROM export_jobs e
      LEFT JOIN campaigns c ON c.id = e.campaign_id
      ORDER BY e.created_at DESC
      LIMIT 30`
    )
    .all() as unknown as ExportJob[];
}

export function getExportJobForDownload(
  db: DatabaseSync,
  id: string
): ExportJob | undefined {
  return db
    .prepare('SELECT * FROM export_jobs WHERE id = ?')
    .get(id) as unknown as ExportJob | undefined;
}

export function getSystemSettings(db: DatabaseSync): SystemSettings {
  const rows = db
    .prepare('SELECT key, value FROM app_settings')
    .all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    bot_username: map.get('bot_username') || 'OptInVerifyBot',
    admin_chat_id: map.get('admin_chat_id') || '',
    retention_days: Math.max(1, Number(map.get('retention_days') || 90)),
    notify_on_complete: map.get('notify_on_complete') !== 'false',
    has_bot_token: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    has_webhook_secret: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim()),
    webhook_secret_path: map.get('webhook_secret_path') || 'tg_hook_default',
  };
}

export function updateSystemSettings(
  db: DatabaseSync,
  updates: {
    bot_username?: string;
    admin_chat_id?: string;
    retention_days?: number;
    notify_on_complete?: boolean;
  }
): SystemSettings {
  const upsert = db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  if (typeof updates.bot_username === 'string') {
    const clean = updates.bot_username.trim().replace(/^@/, '').replace(/[^A-Za-z0-9_]/g, '');
    upsert.run('bot_username', clean || 'OptInVerifyBot');
  }
  if (typeof updates.admin_chat_id === 'string') {
    const cleanChat = updates.admin_chat_id.trim().replace(/[^0-9-]/g, '');
    upsert.run('admin_chat_id', cleanChat);
  }
  if (typeof updates.retention_days === 'number' && Number.isFinite(updates.retention_days)) {
    const days = Math.min(3650, Math.max(1, Math.floor(updates.retention_days)));
    upsert.run('retention_days', String(days));
  }
  if (typeof updates.notify_on_complete === 'boolean') {
    upsert.run('notify_on_complete', String(updates.notify_on_complete));
  }

  return getSystemSettings(db);
}

export function purgeExpiredRetentionRecords(
  db: DatabaseSync,
  retentionDays: number
): { deletedNumbers: number; deletedExports: number } {
  const cutoff = new Date(
    Date.now() - Math.max(1, retentionDays) * 86400_000
  ).toISOString();
  const numRes = db
    .prepare('DELETE FROM verified_numbers WHERE created_at < ?')
    .run(cutoff);
  const expRes = db
    .prepare('DELETE FROM export_jobs WHERE expires_at < ?')
    .run(new Date().toISOString());

  return {
    deletedNumbers: Number(numRes.changes ?? 0),
    deletedExports: Number(expRes.changes ?? 0),
  };
}
