import { NextResponse } from 'next/server';
import { getDb, insertErrorLog, type AppDatabase } from './db';
import type { ErrorLogLevel, ErrorLogSource } from '@/lib/domain/types';

/**
 * Masks Telegram bot tokens, Bearer tokens, and secret credentials before storing logs.
 */
export function redactSensitiveText(input: string): string {
  if (!input) return '';
  return input
    .replace(/bot\d+:[A-Za-z0-9_-]{10,}/gi, 'bot[REDACTED_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/(x-telegram-bot-api-secret-token["':=\s]+)[^\s"',}]+/gi, '$1[REDACTED]')
    .slice(0, 4000);
}

export async function recordAppError(params: {
  db?: AppDatabase | null;
  source: ErrorLogSource;
  level?: ErrorLogLevel;
  route?: string | null;
  statusCode?: number | null;
  message: string;
  details?: unknown;
}): Promise<string | null> {
  const safeMessage = redactSensitiveText(params.message || 'خطای نامشخص');
  let rawDetails = '';
  if (params.details instanceof Error) {
    rawDetails = params.details.stack || params.details.message;
  } else if (typeof params.details === 'string') {
    rawDetails = params.details;
  } else if (params.details !== undefined && params.details !== null) {
    try {
      rawDetails = JSON.stringify(params.details);
    } catch {
      rawDetails = String(params.details);
    }
  }

  const safeDetails = rawDetails ? redactSensitiveText(rawDetails) : null;

  try {
    const db = params.db ?? (await getDb());
    const created = await insertErrorLog(db, {
      source: params.source,
      level: params.level ?? 'error',
      route: params.route ?? null,
      statusCode: params.statusCode ?? null,
      message: safeMessage.slice(0, 500),
      details: safeDetails,
    });
    return created.id;
  } catch (logErr) {
    console.error('[recordAppError failed]', logErr);
    return null;
  }
}

export async function jsonErrorResponse(params: {
  db?: AppDatabase | null;
  source: ErrorLogSource;
  route: string;
  status?: number;
  userMessage: string;
  error: unknown;
}): Promise<NextResponse> {
  const status = params.status ?? 500;
  const errMsg =
    params.error instanceof Error
      ? params.error.message
      : String(params.error ?? 'Unknown error');

  const logId = await recordAppError({
    db: params.db,
    source: params.source,
    level: status >= 500 ? 'error' : 'warn',
    route: params.route,
    statusCode: status,
    message: `${params.userMessage}${errMsg ? ` (${redactSensitiveText(errMsg).slice(0, 140)})` : ''}`,
    details: params.error,
  });

  return NextResponse.json(
    {
      error: params.userMessage,
      details: redactSensitiveText(errMsg).slice(0, 300),
      logId,
    },
    { status }
  );
}
