import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const globalForAuth = globalThis as typeof globalThis & {
  __optinEphemeralSigningKey?: string;
};

function getSigningKey(): string {
  const configured = process.env.SESSION_SECRET || process.env.ADMIN_PASSCODE;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  if (!globalForAuth.__optinEphemeralSigningKey) {
    globalForAuth.__optinEphemeralSigningKey = randomBytes(32).toString('hex');
  }
  return globalForAuth.__optinEphemeralSigningKey;
}

export function hashPasswordScrypt(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const actualBuf = scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

export interface SignedTokenPayload {
  sub: string;
  scope: 'admin' | 'export_download';
  exp: number;
  resourceId?: string;
}

export function signToken(payload: SignedTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSigningKey()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(
  token: string,
  expectedScope: 'admin' | 'export_download',
  nowMs = Date.now()
): SignedTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);

  const expectedSig = createHmac('sha256', getSigningKey()).update(encoded).digest('base64url');
  if (!timingSafeEqualString(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedTokenPayload;
    if (parsed.scope !== expectedScope) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < nowMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}
