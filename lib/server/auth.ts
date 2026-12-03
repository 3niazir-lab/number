import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getDb, type AppDatabase } from './db';
import { getRuntimeEnvVar } from './cf-env';
import { parseBearerToken, validatePasscodeStrength } from '@/lib/domain/auth';

export type AuthMode = 'claim_required' | 'login_required';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function getAuthMode(dbArg?: AppDatabase): Promise<AuthMode> {
  const envPasscode = await getRuntimeEnvVar('ADMIN_PASSCODE');
  if (envPasscode && envPasscode.length > 0) {
    return 'login_required';
  }
  const db = dbArg ?? (await getDb());
  const existing = await db.get('SELECT id FROM admin_auth WHERE id = 1');
  return existing ? 'login_required' : 'claim_required';
}

export async function claimInitialAdminPasscode(
  passcode: string,
  dbArg?: AppDatabase
): Promise<{ ok: true; token: string } | { ok: false; status: number; error: string }> {
  const envPasscode = await getRuntimeEnvVar('ADMIN_PASSCODE');
  if (envPasscode && envPasscode.length > 0) {
    return {
      ok: false,
      status: 409,
      error: 'رمز عبور مدیر از طریق متغیر محیطی سرور پیکربندی شده است.',
    };
  }

  const strength = validatePasscodeStrength(passcode);
  if (!strength.valid) {
    return { ok: false, status: 400, error: strength.error! };
  }

  const db = dbArg ?? (await getDb());
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  const now = new Date().toISOString();

  const res = await db.run(
    `INSERT INTO admin_auth (id, password_hash, salt, updated_at)
     VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO NOTHING`,
    hash,
    salt,
    now
  );

  if (res.changes === 0) {
    return {
      ok: false,
      status: 409,
      error: 'رمز عبور مدیر قبلاً ثبت شده است. لطفاً وارد شوید.',
    };
  }

  const token = await issueAdminSession(db);
  return { ok: true, token };
}

export async function verifyAdminPasscode(
  passcode: string,
  dbArg?: AppDatabase
): Promise<{ ok: true; token: string } | { ok: false; status: number; error: string }> {
  if (!passcode || typeof passcode !== 'string') {
    return { ok: false, status: 400, error: 'رمز عبور وارد نشده است.' };
  }

  const db = dbArg ?? (await getDb());
  const envPasscode = await getRuntimeEnvVar('ADMIN_PASSCODE');
  if (envPasscode && envPasscode.length > 0) {
    if (!timingSafeCompare(passcode, envPasscode)) {
      return { ok: false, status: 401, error: 'رمز عبور نامعتبر است.' };
    }
    return { ok: true, token: await issueAdminSession(db) };
  }

  const row = await db.get<{ password_hash: string; salt: string }>(
    'SELECT password_hash, salt FROM admin_auth WHERE id = 1'
  );

  if (!row) {
    return {
      ok: false,
      status: 409,
      error: 'ابتدا باید رمز عبور مدیر برای اولین بار تنظیم شود.',
    };
  }

  const candidateHash = crypto.scryptSync(passcode, row.salt, 64).toString('hex');
  if (!timingSafeCompare(candidateHash, row.password_hash)) {
    return { ok: false, status: 401, error: 'رمز عبور نامعتبر است.' };
  }

  return { ok: true, token: await issueAdminSession(db) };
}

export async function issueAdminSession(dbArg?: AppDatabase): Promise<string> {
  const db = dbArg ?? (await getDb());
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 3600_000).toISOString();

  await db.run(
    'DELETE FROM admin_sessions WHERE expires_at < ?',
    now.toISOString()
  );
  await db.run(
    'INSERT INTO admin_sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)',
    tokenHash,
    now.toISOString(),
    expiresAt
  );

  return token;
}

export async function verifySessionToken(
  token: string | null,
  dbArg?: AppDatabase
): Promise<boolean> {
  if (!token) return false;
  const db = dbArg ?? (await getDb());
  const tokenHash = hashToken(token);
  const row = await db.get<{ expires_at: string }>(
    'SELECT expires_at FROM admin_sessions WHERE token_hash = ?',
    tokenHash
  );

  if (!row) return false;
  return new Date(row.expires_at).getTime() > Date.now();
}

export async function revokeSessionToken(
  token: string | null,
  dbArg?: AppDatabase
): Promise<void> {
  if (!token) return;
  const db = dbArg ?? (await getDb());
  const tokenHash = hashToken(token);
  await db.run('DELETE FROM admin_sessions WHERE token_hash = ?', tokenHash);
}

export async function requireAdminRequest(req: NextRequest): Promise<boolean> {
  const token = parseBearerToken(req.headers.get('authorization'));
  return verifySessionToken(token);
}
