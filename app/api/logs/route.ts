import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import {
  clearErrorLogs,
  getDb,
  getSystemDiagnostics,
  listErrorLogs,
} from '@/lib/server/db';
import { jsonErrorResponse, recordAppError } from '@/lib/server/logger';
import type { ErrorLogLevel, ErrorLogSource } from '@/lib/domain/types';

export const runtime = 'nodejs';

const ALLOWED_LEVELS = new Set<ErrorLogLevel>(['error', 'warn']);
const ALLOWED_SOURCES = new Set<ErrorLogSource>([
  'server_api',
  'webhook',
  'database',
  'telegram_api',
  'client',
]);

export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    const sp = req.nextUrl.searchParams;
    const rawLevel = sp.get('level') ?? 'all';
    const rawSource = sp.get('source') ?? 'all';
    const search = sp.get('search') ?? '';
    const limit = Number(sp.get('limit') ?? 100);

    const level: ErrorLogLevel | 'all' = ALLOWED_LEVELS.has(
      rawLevel as ErrorLogLevel
    )
      ? (rawLevel as ErrorLogLevel)
      : 'all';
    const source: ErrorLogSource | 'all' = ALLOWED_SOURCES.has(
      rawSource as ErrorLogSource
    )
      ? (rawSource as ErrorLogSource)
      : 'all';

    const db = await getDb();
    const [logs, diagnostics] = await Promise.all([
      listErrorLogs(db, {
        level,
        source,
        search,
        limit: Number.isFinite(limit) ? limit : 100,
      }),
      getSystemDiagnostics(db),
    ]);

    return NextResponse.json({ logs, diagnostics });
  } catch (err) {
    return jsonErrorResponse({
      source: 'database',
      route: 'GET /api/logs',
      userMessage: 'خطا در دریافت گزارش خطاهای برنامه.',
      error: err,
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    let body: {
      source?: ErrorLogSource;
      level?: ErrorLogLevel;
      route?: string;
      statusCode?: number;
      message?: string;
      details?: string;
    } = {};

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
    }

    const message = (body.message ?? '').trim();
    if (!message) {
      return NextResponse.json({ error: 'متن خطا خالی است.' }, { status: 400 });
    }

    const source: ErrorLogSource = ALLOWED_SOURCES.has(
      body.source as ErrorLogSource
    )
      ? (body.source as ErrorLogSource)
      : 'client';
    const level: ErrorLogLevel = ALLOWED_LEVELS.has(body.level as ErrorLogLevel)
      ? (body.level as ErrorLogLevel)
      : 'error';

    const db = await getDb();
    const id = await recordAppError({
      db,
      source,
      level,
      route: body.route ?? null,
      statusCode: typeof body.statusCode === 'number' ? body.statusCode : null,
      message,
      details: body.details ?? null,
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'POST /api/logs',
      userMessage: 'ثبت گزارش خطا ناموفق بود.',
      error: err,
    });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    const db = await getDb();
    const deletedCount = await clearErrorLogs(db);
    return NextResponse.json({ ok: true, deletedCount });
  } catch (err) {
    return jsonErrorResponse({
      source: 'database',
      route: 'DELETE /api/logs',
      userMessage: 'پاک‌سازی گزارش خطاها با مشکل مواجه شد.',
      error: err,
    });
  }
}
