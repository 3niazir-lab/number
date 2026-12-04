import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  getRuntimeCloudflareEnv,
  getRuntimeEnvVar,
  type D1DatabaseLike,
} from './cf-env';
import type {
  Campaign,
  CampaignStatus,
  ErrorLogLevel,
  ErrorLogRecord,
  ErrorLogSource,
  ExportFormat,
  ExportJob,
  PhoneVerificationStatus,
  RecordSource,
  SystemDiagnostics,
  SystemSettings,
  VerifiedNumberRecord,
} from '@/lib/domain/types';

export interface AppDatabase {
  kind: 'd1' | 'sqlite';
  all<T = Record<string, unknown>>(
    sql: string,
    ...params: unknown[]
  ): Promise<T[]>;
  get<T = Record<string, unknown>>(
    sql: string,
    ...params: unknown[]
  ): Promise<T | undefined>;
  run(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
  batch(
    statements: Array<{ sql: string; params?: unknown[] }>
  ): Promise<Array<{ changes: number }>>;
}

let sqliteDbInstance: AppDatabase | null = null;
const initializedD1s = new WeakSet<object>();

function wrapSqlite(sqlite: DatabaseSync): AppDatabase {
  return {
    kind: 'sqlite',
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      return sqlite
        .prepare(sql)
        .all(...(params as Array<string | number | null | Uint8Array>)) as unknown as T[];
    },
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      return sqlite
        .prepare(sql)
        .get(...(params as Array<string | number | null | Uint8Array>)) as
        | T
        | undefined;
    },
    async run(sql: string, ...params: unknown[]) {
      const res = sqlite
        .prepare(sql)
        .run(...(params as Array<string | number | null | Uint8Array>));
      return { changes: Number(res.changes ?? 0) };
    },
    async batch(statements) {
      if (statements.length === 0) return [];
      const results: Array<{ changes: number }> = [];
      sqlite.exec('BEGIN');
      try {
        for (const item of statements) {
          const res = sqlite
            .prepare(item.sql)
            .run(
              ...((item.params ?? []) as Array<string | number | null | Uint8Array>)
            );
          results.push({ changes: Number(res.changes ?? 0) });
        }
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
      return results;
    },
  };
}

function wrapD1(d1: D1DatabaseLike): AppDatabase {
  return {
    kind: 'd1',
    async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      const res = await d1.prepare(sql).bind(...params).all<T>();
      return res.results ?? [];
    },
    async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]) {
      const row = await d1.prepare(sql).bind(...params).first<T>();
      return row ?? undefined;
    },
    async run(sql: string, ...params: unknown[]) {
      const res = await d1.prepare(sql).bind(...params).run();
      return { changes: Number(res.meta?.changes ?? 0) };
    },
    async batch(statements) {
      if (statements.length === 0) return [];
      const results: Array<{ changes: number }> = [];
      const CHUNK_SIZE = 50;
      for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
        const chunk = statements.slice(i, i + CHUNK_SIZE);
        const prepared = chunk.map((s) =>
          d1.prepare(s.sql).bind(...(s.params ?? []))
        );
        const batchRes = await d1.batch(prepared);
        for (const item of batchRes) {
          results.push({ changes: Number(item.meta?.changes ?? 0) });
        }
      }
      return results;
    },
  };
}

function resolveDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim() || './data/optin.db';
  return path.resolve(process.cwd(), configured);
}

export async function getDb(): Promise<AppDatabase> {
  const cfEnv = await getRuntimeCloudflareEnv();
  if (cfEnv.DB) {
    const db = wrapD1(cfEnv.DB);
    if (!initializedD1s.has(cfEnv.DB)) {
      await initializeSchema(db);
      initializedD1s.add(cfEnv.DB);
    }
    return db;
  }

  if (sqliteDbInstance) return sqliteDbInstance;

  const { DatabaseSync } = await import('node:sqlite');
  let sqlite: DatabaseSync;
  try {
    const dbPath = resolveDbPath();
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    sqlite = new DatabaseSync(dbPath);
    sqlite.exec('PRAGMA journal_mode = WAL;');
  } catch {
    sqlite = new DatabaseSync(':memory:');
  }

  sqlite.exec('PRAGMA foreign_keys = ON;');
  const db = wrapSqlite(sqlite);
  await initializeSchema(db);
  await seedDemoDataIfEmpty(db);

  sqliteDbInstance = db;
  return db;
}

/**
 * Allows unit tests to initialize an isolated in-memory SQLite database.
 */
export async function createIsolatedTestDb(): Promise<AppDatabase> {
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const db = wrapSqlite(sqlite);
  await initializeSchema(db);
  return db;
}

export async function initializeSchema(db: AppDatabase): Promise<void> {
  const botUsername =
    (await getRuntimeEnvVar('TELEGRAM_BOT_USERNAME')) || 'OptInVerifyBot';
  const adminChatId = (await getRuntimeEnvVar('TELEGRAM_ADMIN_CHAT_ID')) || '';
  const appUrl = (await getRuntimeEnvVar('APP_URL')) || 'local';
  const defaultWebhookPath =
    'tg_hook_' +
    crypto.createHash('sha256').update(appUrl).digest('hex').slice(0, 12);

  await db.batch([
    {
      sql: `CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'collecting' CHECK (status IN ('draft', 'collecting', 'paused', 'completed', 'cancelled')),
        target_count INTEGER,
        created_at TEXT NOT NULL,
        completed_at TEXT
      )`,
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status)',
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_campaigns_created ON campaigns(created_at DESC)',
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS verified_numbers (
        id TEXT PRIMARY KEY,
        phone_e164 TEXT NOT NULL UNIQUE,
        campaign_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'not_verified' CHECK (status IN ('telegram_confirmed', 'not_verified')),
        consent_at TEXT,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
      )`,
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_verified_numbers_campaign ON verified_numbers(campaign_id)',
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_verified_numbers_status ON verified_numbers(status)',
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_verified_numbers_campaign_status ON verified_numbers(campaign_id, status)',
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_verified_numbers_created ON verified_numbers(created_at DESC)',
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS webhook_updates (
        update_id INTEGER PRIMARY KEY,
        processed_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS export_jobs (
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
      )`,
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_export_jobs_created ON export_jobs(created_at DESC)',
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_export_jobs_expires ON export_jobs(expires_at)',
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS export_artifacts (
        export_id TEXT PRIMARY KEY,
        content_base64 TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (export_id) REFERENCES export_jobs(id) ON DELETE CASCADE
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS admin_auth (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS admin_sessions (
        token_hash TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`,
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at)',
    },
    {
      sql: `CREATE TABLE IF NOT EXISTS error_logs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT 'error' CHECK (level IN ('error', 'warn')),
        route TEXT,
        status_code INTEGER,
        message TEXT NOT NULL,
        details TEXT,
        created_at TEXT NOT NULL
      )`,
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at DESC)',
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_error_logs_level ON error_logs(level)',
    },
    {
      sql: 'CREATE INDEX IF NOT EXISTS idx_error_logs_source ON error_logs(source)',
    },
    {
      sql: 'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING',
      params: ['bot_username', botUsername],
    },
    {
      sql: 'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING',
      params: ['admin_chat_id', adminChatId],
    },
    {
      sql: 'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING',
      params: ['retention_days', '90'],
    },
    {
      sql: 'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING',
      params: ['notify_on_complete', 'true'],
    },
    {
      sql: 'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING',
      params: ['webhook_secret_path', defaultWebhookPath],
    },
  ]);

  // Upgrade existing D1/SQLite campaigns tables created before target_count existed
  try {
    const columns = await db.all<{ name: string }>(
      'PRAGMA table_info(campaigns)'
    );
    if (!columns.some((c) => c.name === 'target_count')) {
      await db.run('ALTER TABLE campaigns ADD COLUMN target_count INTEGER');
    }
  } catch {
    // Ignore if already exists
  }
}

async function seedDemoDataIfEmpty(db: AppDatabase): Promise<void> {
  const countRow = await db.get<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM campaigns'
  );
  if (Number(countRow?.cnt ?? 0) > 0) return;

  const now = Date.now();
  const c1Id = crypto.randomUUID();
  const c2Id = crypto.randomUUID();
  const c3Id = crypto.randomUUID();

  const statements: Array<{ sql: string; params: unknown[] }> = [
    {
      sql: 'INSERT INTO campaigns (id, code, name, status, target_count, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [
        c1Id,
        'WINTER_VIP_01',
        'تایید شماره مشتریان باشگاه مشتریان زمستان',
        'collecting',
        10,
        new Date(now - 5 * 86400_000).toISOString(),
        null,
      ],
    },
    {
      sql: 'INSERT INTO campaigns (id, code, name, status, target_count, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [
        c2Id,
        'SUPPORT_OPTIN_02',
        'اطلاع‌رسانی وضعیت سفارش و پشتیبانی تلگرام',
        'collecting',
        null,
        new Date(now - 2 * 86400_000).toISOString(),
        null,
      ],
    },
    {
      sql: 'INSERT INTO campaigns (id, code, name, status, target_count, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [
        c3Id,
        'AUTUMN_CLOSE_03',
        'کمپین رضایت‌سنجی پاییز',
        'completed',
        null,
        new Date(now - 14 * 86400_000).toISOString(),
        new Date(now - 7 * 86400_000).toISOString(),
      ],
    },
  ];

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
    statements.push({
      sql: `INSERT INTO verified_numbers (id, phone_e164, campaign_id, status, consent_at, source, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(phone_e164) DO NOTHING`,
      params: [
        crypto.randomUUID(),
        s.phone,
        s.cid,
        'telegram_confirmed',
        ts,
        'telegram_contact_share',
        ts,
      ],
    });
  }

  const pendingSamples = [
    { phone: '+989128801122', cid: c1Id, minsAgo: 500 },
    { phone: '+989352204411', cid: c1Id, minsAgo: 500 },
    { phone: '+989197703322', cid: c2Id, minsAgo: 720 },
    { phone: '+989103305544', cid: c2Id, minsAgo: 720 },
  ];

  for (const p of pendingSamples) {
    const ts = new Date(now - p.minsAgo * 60_000).toISOString();
    statements.push({
      sql: `INSERT INTO verified_numbers (id, phone_e164, campaign_id, status, consent_at, source, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(phone_e164) DO NOTHING`,
      params: [
        crypto.randomUUID(),
        p.phone,
        p.cid,
        'not_verified',
        null,
        'excel_import',
        ts,
      ],
    });
  }

  await db.batch(statements);
}

export async function listCampaigns(db: AppDatabase): Promise<Campaign[]> {
  const rows = await db.all<{
    id: string;
    code: string;
    name: string;
    status: CampaignStatus;
    target_count: number | null;
    created_at: string;
    completed_at: string | null;
    confirmed_count: number | null;
    not_verified_count: number | null;
    total_count: number | null;
  }>(
    `SELECT
      c.id,
      c.code,
      c.name,
      c.status,
      c.target_count,
      c.created_at,
      c.completed_at,
      SUM(CASE WHEN v.status = 'telegram_confirmed' THEN 1 ELSE 0 END) AS confirmed_count,
      SUM(CASE WHEN v.status = 'not_verified' THEN 1 ELSE 0 END) AS not_verified_count,
      COUNT(v.id) AS total_count
    FROM campaigns c
    LEFT JOIN verified_numbers v ON v.campaign_id = c.id
    GROUP BY c.id
    ORDER BY c.created_at DESC`
  );

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    status: r.status,
    target_count:
      r.target_count !== null && r.target_count !== undefined
        ? Number(r.target_count)
        : null,
    created_at: r.created_at,
    completed_at: r.completed_at,
    confirmed_count: Number(r.confirmed_count ?? 0),
    not_verified_count: Number(r.not_verified_count ?? 0),
    total_count: Number(r.total_count ?? 0),
  }));
}

export async function createCampaign(
  db: AppDatabase,
  name: string,
  code?: string,
  targetCount?: number | null
): Promise<Campaign> {
  const id = crypto.randomUUID();
  const cleanName = name.trim();
  const cleanCode =
    code?.trim().replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() ||
    `CMP_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const cleanTarget =
    typeof targetCount === 'number' &&
    Number.isFinite(targetCount) &&
    targetCount > 0
      ? Math.floor(targetCount)
      : null;
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO campaigns (id, code, name, status, target_count, created_at, completed_at)
     VALUES (?, ?, ?, 'collecting', ?, ?, NULL)`,
    id,
    cleanCode,
    cleanName,
    cleanTarget,
    now
  );

  return {
    id,
    code: cleanCode,
    name: cleanName,
    status: 'collecting',
    target_count: cleanTarget,
    created_at: now,
    completed_at: null,
    confirmed_count: 0,
    not_verified_count: 0,
    total_count: 0,
  };
}

export async function updateCampaignStatus(
  db: AppDatabase,
  id: string,
  status: CampaignStatus
): Promise<boolean> {
  const completedAt = status === 'completed' ? new Date().toISOString() : null;
  const info = await db.run(
    `UPDATE campaigns
     SET status = ?,
         completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END
     WHERE id = ?`,
    status,
    status,
    completedAt,
    id
  );

  return info.changes > 0;
}

export async function deleteCampaign(
  db: AppDatabase,
  id: string
): Promise<boolean> {
  const info = await db.run('DELETE FROM campaigns WHERE id = ?', id);
  return info.changes > 0;
}

export async function recordTelegramOptIn(
  db: AppDatabase,
  params: {
    updateId: number;
    phoneE164: string;
    campaignCode: string | null;
  }
): Promise<{
  status: 'recorded' | 'upgraded' | 'duplicate_update' | 'no_active_campaign';
  campaignId?: string;
}> {
  const existingUpdate = await db.get(
    'SELECT update_id FROM webhook_updates WHERE update_id = ?',
    params.updateId
  );

  if (existingUpdate) {
    return { status: 'duplicate_update' };
  }

  let campaign: { id: string; status: string } | undefined;
  if (params.campaignCode) {
    campaign = await db.get<{ id: string; status: string }>(
      'SELECT id, status FROM campaigns WHERE code = ?',
      params.campaignCode
    );
  }
  if (!campaign) {
    campaign = await db.get<{ id: string; status: string }>(
      "SELECT id, status FROM campaigns WHERE status = 'collecting' ORDER BY created_at DESC LIMIT 1"
    );
  }

  if (!campaign) {
    return { status: 'no_active_campaign' };
  }

  const now = new Date().toISOString();

  await db.run(
    'INSERT INTO webhook_updates (update_id, processed_at) VALUES (?, ?) ON CONFLICT(update_id) DO NOTHING',
    params.updateId,
    now
  );

  const existingNum = await db.get<{ id: string; status: string }>(
    'SELECT id, status FROM verified_numbers WHERE phone_e164 = ?',
    params.phoneE164
  );

  if (existingNum) {
    if (existingNum.status !== 'telegram_confirmed') {
      await db.run(
        `UPDATE verified_numbers
         SET status = 'telegram_confirmed',
             consent_at = ?,
             source = 'telegram_contact_share',
             campaign_id = ?
         WHERE id = ?`,
        now,
        campaign.id,
        existingNum.id
      );
      return { status: 'upgraded', campaignId: campaign.id };
    }
    return { status: 'recorded', campaignId: campaign.id };
  }

  await db.run(
    `INSERT INTO verified_numbers (id, phone_e164, campaign_id, status, consent_at, source, created_at)
     VALUES (?, ?, ?, 'telegram_confirmed', ?, 'telegram_contact_share', ?)
     ON CONFLICT(phone_e164) DO NOTHING`,
    crypto.randomUUID(),
    params.phoneE164,
    campaign.id,
    now,
    now
  );

  return { status: 'recorded', campaignId: campaign.id };
}

/**
 * Inserts generated or imported numbers as `not_verified` using multi-row SQL inserts
 * (15 rows * 5 params = 75 bound parameters per statement, keeping D1 subrequests fast and bounded).
 */
export async function importNotVerifiedBatch(
  db: AppDatabase,
  params: {
    campaignId: string;
    phonesE164: string[];
    source: Extract<
      RecordSource,
      'excel_import' | 'csv_import' | 'range_generator'
    >;
  }
): Promise<{ insertedCount: number; alreadyExistsCount: number }> {
  if (params.phonesE164.length === 0) {
    return { insertedCount: 0, alreadyExistsCount: 0 };
  }

  const now = new Date().toISOString();
  const ROWS_PER_STATEMENT = 15;
  const statements: Array<{ sql: string; params: unknown[] }> = [];

  for (let i = 0; i < params.phonesE164.length; i += ROWS_PER_STATEMENT) {
    const chunk = params.phonesE164.slice(i, i + ROWS_PER_STATEMENT);
    const placeholders = chunk
      .map(() => "(?, ?, ?, 'not_verified', NULL, ?, ?)")
      .join(', ');
    const sql = `INSERT INTO verified_numbers (id, phone_e164, campaign_id, status, consent_at, source, created_at)
      VALUES ${placeholders}
      ON CONFLICT(phone_e164) DO NOTHING`;

    const bindParams: unknown[] = [];
    for (const phone of chunk) {
      bindParams.push(
        crypto.randomUUID(),
        phone,
        params.campaignId,
        params.source,
        now
      );
    }

    statements.push({ sql, params: bindParams });
  }

  const results = await db.batch(statements);
  let insertedCount = 0;
  for (const res of results) {
    insertedCount += Number(res.changes ?? 0);
  }
  const alreadyExistsCount = Math.max(
    0,
    params.phonesE164.length - insertedCount
  );

  return { insertedCount, alreadyExistsCount };
}

export async function listVerifiedNumbers(
  db: AppDatabase,
  filters: {
    search?: string;
    status?: PhoneVerificationStatus | 'all';
    campaignId?: string;
    limit?: number;
    offset?: number;
  }
): Promise<{ items: VerifiedNumberRecord[]; total: number }> {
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

  const countRow = await db.get<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM verified_numbers v ${where}`,
    ...args
  );

  const rows = await db.all<VerifiedNumberRecord>(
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
    LIMIT ? OFFSET ?`,
    ...args,
    limit,
    offset
  );

  return {
    items: rows,
    total: Number(countRow?.cnt ?? 0),
  };
}

export async function deleteVerifiedNumber(
  db: AppDatabase,
  id: string
): Promise<boolean> {
  const info = await db.run('DELETE FROM verified_numbers WHERE id = ?', id);
  return info.changes > 0;
}

export async function getConfirmedNumbersForExport(
  db: AppDatabase,
  campaignId?: string | null
): Promise<Array<{ phone_e164: string; status: PhoneVerificationStatus }>> {
  if (campaignId && campaignId !== 'all') {
    return db.all<{
      phone_e164: string;
      status: PhoneVerificationStatus;
    }>(
      `SELECT phone_e164, status
       FROM verified_numbers
       WHERE status = 'telegram_confirmed' AND campaign_id = ?
       ORDER BY consent_at DESC`,
      campaignId
    );
  }
  return db.all<{
    phone_e164: string;
    status: PhoneVerificationStatus;
  }>(
    `SELECT phone_e164, status
     FROM verified_numbers
     WHERE status = 'telegram_confirmed'
     ORDER BY consent_at DESC`
  );
}

export async function createExportJobRecord(
  db: AppDatabase,
  params: {
    id: string;
    campaignId: string | null;
    format: ExportFormat;
    recordCount: number;
    r2ObjectKey: string;
    downloadToken: string;
    expiresAt: string;
  }
): Promise<ExportJob> {
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO export_jobs (id, campaign_id, format, status, record_count, r2_object_key, download_token, expires_at, created_at)
     VALUES (?, ?, ?, 'ready', ?, ?, ?, ?, ?)`,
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

export async function saveExportArtifactBlob(
  db: AppDatabase,
  exportId: string,
  buffer: Uint8Array
): Promise<void> {
  const b64 = Buffer.from(buffer).toString('base64');
  await db.run(
    `INSERT INTO export_artifacts (export_id, content_base64, created_at)
     VALUES (?, ?, ?)
     ON CONFLICT(export_id) DO UPDATE SET content_base64 = excluded.content_base64`,
    exportId,
    b64,
    new Date().toISOString()
  );
}

export async function loadExportArtifactBlob(
  db: AppDatabase,
  exportId: string
): Promise<Buffer | null> {
  const row = await db.get<{ content_base64: string }>(
    'SELECT content_base64 FROM export_artifacts WHERE export_id = ?',
    exportId
  );
  if (!row) return null;
  return Buffer.from(row.content_base64, 'base64');
}

export async function listExportJobs(db: AppDatabase): Promise<ExportJob[]> {
  return db.all<ExportJob>(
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
  );
}

export async function getExportJobForDownload(
  db: AppDatabase,
  id: string
): Promise<ExportJob | undefined> {
  return db.get<ExportJob>('SELECT * FROM export_jobs WHERE id = ?', id);
}

export async function getSystemSettings(
  db: AppDatabase
): Promise<SystemSettings> {
  const rows = await db.all<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings'
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const hasBotToken = Boolean(await getRuntimeEnvVar('TELEGRAM_BOT_TOKEN'));
  const hasWebhookSecret = Boolean(
    await getRuntimeEnvVar('TELEGRAM_WEBHOOK_SECRET')
  );

  return {
    bot_username: map.get('bot_username') || 'OptInVerifyBot',
    admin_chat_id: map.get('admin_chat_id') || '',
    retention_days: Math.max(1, Number(map.get('retention_days') || 90)),
    notify_on_complete: map.get('notify_on_complete') !== 'false',
    has_bot_token: hasBotToken,
    has_webhook_secret: hasWebhookSecret,
    webhook_secret_path: map.get('webhook_secret_path') || 'tg_hook_default',
  };
}

export async function updateSystemSettings(
  db: AppDatabase,
  updates: {
    bot_username?: string;
    admin_chat_id?: string;
    retention_days?: number;
    notify_on_complete?: boolean;
  }
): Promise<SystemSettings> {
  const sql =
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value';
  const statements: Array<{ sql: string; params: unknown[] }> = [];

  if (typeof updates.bot_username === 'string') {
    const clean = updates.bot_username
      .trim()
      .replace(/^@/, '')
      .replace(/[^A-Za-z0-9_]/g, '');
    statements.push({
      sql,
      params: ['bot_username', clean || 'OptInVerifyBot'],
    });
  }
  if (typeof updates.admin_chat_id === 'string') {
    const cleanChat = updates.admin_chat_id.trim().replace(/[^0-9-]/g, '');
    statements.push({ sql, params: ['admin_chat_id', cleanChat] });
  }
  if (
    typeof updates.retention_days === 'number' &&
    Number.isFinite(updates.retention_days)
  ) {
    const days = Math.min(3650, Math.max(1, Math.floor(updates.retention_days)));
    statements.push({ sql, params: ['retention_days', String(days)] });
  }
  if (typeof updates.notify_on_complete === 'boolean') {
    statements.push({
      sql,
      params: ['notify_on_complete', String(updates.notify_on_complete)],
    });
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }

  return getSystemSettings(db);
}

export async function purgeExpiredRetentionRecords(
  db: AppDatabase,
  retentionDays: number
): Promise<{ deletedNumbers: number; deletedExports: number }> {
  const nowIso = new Date().toISOString();
  const cutoff = new Date(
    Date.now() - Math.max(1, retentionDays) * 86400_000
  ).toISOString();

  const numRes = await db.run(
    'DELETE FROM verified_numbers WHERE created_at < ?',
    cutoff
  );
  await db.run(
    `DELETE FROM export_artifacts
     WHERE export_id IN (SELECT id FROM export_jobs WHERE expires_at < ?)`,
    nowIso
  );
  const expRes = await db.run(
    'DELETE FROM export_jobs WHERE expires_at < ?',
    nowIso
  );

  return {
    deletedNumbers: Number(numRes.changes ?? 0),
    deletedExports: Number(expRes.changes ?? 0),
  };
}

export async function insertErrorLog(
  db: AppDatabase,
  params: {
    source: ErrorLogSource;
    level: ErrorLogLevel;
    route: string | null;
    statusCode: number | null;
    message: string;
    details: string | null;
  }
): Promise<ErrorLogRecord> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await db.run(
    `INSERT INTO error_logs (id, source, level, route, status_code, message, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    params.source,
    params.level,
    params.route,
    params.statusCode,
    params.message,
    params.details,
    createdAt
  );

  // Keep error_logs bounded to latest 500 records
  await db.run(
    `DELETE FROM error_logs
     WHERE id NOT IN (
       SELECT id FROM error_logs ORDER BY created_at DESC LIMIT 500
     )`
  );

  return {
    id,
    source: params.source,
    level: params.level,
    route: params.route,
    status_code: params.statusCode,
    message: params.message,
    details: params.details,
    created_at: createdAt,
  };
}

export async function listErrorLogs(
  db: AppDatabase,
  filters: {
    level?: ErrorLogLevel | 'all';
    source?: ErrorLogSource | 'all';
    search?: string;
    limit?: number;
  } = {}
): Promise<ErrorLogRecord[]> {
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (filters.level && filters.level !== 'all') {
    clauses.push('level = ?');
    args.push(filters.level);
  }
  if (filters.source && filters.source !== 'all') {
    clauses.push('source = ?');
    args.push(filters.source);
  }
  if (filters.search && filters.search.trim().length > 0) {
    const q = `%${filters.search.trim()}%`;
    clauses.push('(message LIKE ? OR route LIKE ? OR details LIKE ?)');
    args.push(q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(200, Math.max(1, filters.limit ?? 100));

  return db.all<ErrorLogRecord>(
    `SELECT id, source, level, route, status_code, message, details, created_at
     FROM error_logs
     ${where}
     ORDER BY created_at DESC
     LIMIT ?`,
    ...args,
    limit
  );
}

export async function clearErrorLogs(db: AppDatabase): Promise<number> {
  const res = await db.run('DELETE FROM error_logs');
  return Number(res.changes ?? 0);
}

export async function getSystemDiagnostics(
  db: AppDatabase
): Promise<SystemDiagnostics> {
  const cfEnv = await getRuntimeCloudflareEnv();
  const [settings, cmpRow, numRow, errRow] = await Promise.all([
    getSystemSettings(db),
    db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM campaigns'),
    db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM verified_numbers'),
    db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM error_logs'),
  ]);

  return {
    databaseKind: db.kind,
    databaseHealthy: true,
    hasBotToken: settings.has_bot_token,
    hasWebhookSecret: settings.has_webhook_secret,
    hasAdminChatId: Boolean(settings.admin_chat_id),
    hasR2Bucket: Boolean(cfEnv.EXPORTS_BUCKET),
    campaignsCount: Number(cmpRow?.cnt ?? 0),
    numbersCount: Number(numRow?.cnt ?? 0),
    errorLogsCount: Number(errRow?.cnt ?? 0),
    checkedAt: new Date().toISOString(),
  };
}
