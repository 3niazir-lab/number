import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { NextRequest } from 'next/server';
import { getDb } from './db';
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

export function getAuthMode(db: DatabaseSync = getDb()): AuthMode {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return 'login_required';
  }
  const existing = db
    .prepare('SELECT id FROM admin_auth WHERE id = 1')
    .get();
  return existing ? 'login_required' : 'claim_required';
}

export function claimInitialAdminPasscode(
  passcode: string,
  db: DatabaseSync = getDb()
): { ok: true; token: string } | { ok: false; status: number; error: string } {
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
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

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  const now = new Date().toISOString();

  const res = db
    .prepare(
      `INSERT INTO admin_auth (id, password_hash, salt, updated_at)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`
    )
    .run(hash, salt, now);

  if (res.changes === 0) {
    return {
      ok: false,
      status: 409,
      error: 'رمز عبور مدیر قبلاً ثبت شده است. لطفاً وارد شوید.',
    };
  }

  const token = issueAdminSession(db);
  return { ok: true, token };
}

export function verifyAdminPasscode(
  passcode: string,
  db: DatabaseSync = getDb()
): { ok: true; token: string } | { ok: false; status: number; error: string } {
  if (!passcode || typeof passcode !== 'string') {
    return { ok: false, status: 400, error: 'رمز عبور وارد نشده است.' };
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode && envPasscode.length > 0) {
    if (!timingSafeCompare(passcode, envPasscode)) {
      return { ok: false, status: 401, error: 'رمز عبور نامعتبر است.' };
    }
    return { ok: true, token: issueAdminSession(db) };
  }

  const row = db
    .prepare('SELECT password_hash, salt FROM admin_auth WHERE id = 1')
    .get() as { password_hash: string; salt: string } | undefined;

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

  return { ok: true, token: issueAdminSession(db) };
}

export function issueAdminSession(db: DatabaseSync = getDb()): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 3600_000).toISOString();

  db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(
    now.toISOString()
  );
  db.prepare(
    'INSERT INTO admin_sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)'
  ).run(tokenHash, now.toISOString(), expiresAt);

  return token;
}

export function verifySessionToken(
  token: string | null,
  db: DatabaseSync = getDb()
): boolean {
  if (!token) return false;
  const tokenHash = hashToken(token);
  const row = db
    .prepare('SELECT expires_at FROM admin_sessions WHERE token_hash = ?')
    .get(tokenHash) as { expires_at: string } | undefined;

  if (!row) return false;
  return new Date(row.expires_at).getTime() > Date.now();
}

export function revokeSessionToken(
  token: string | null,
  db: DatabaseSync = getDb()
): void {
  if (!token) return;
  const tokenHash = hashToken(token);
  db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
}

export function requireAdminRequest(req: NextRequest): boolean {
  const token = parseBearerToken(req.headers.get('authorization'));
  return verifySessionToken(token);
}
