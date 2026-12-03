import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import {
  getDb,
  getSystemSettings,
  purgeExpiredRetentionRecords,
  updateSystemSettings,
} from '@/lib/server/db';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!requireAdminRequest(req)) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }
  const db = getDb();
  return NextResponse.json({ settings: getSystemSettings(db) });
}

export async function PATCH(req: NextRequest) {
  if (!requireAdminRequest(req)) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  let body: {
    bot_username?: string;
    admin_chat_id?: string;
    retention_days?: number;
    notify_on_complete?: boolean;
  } = {};

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  const db = getDb();
  const settings = updateSystemSettings(db, body);
  return NextResponse.json({ settings });
}

export async function POST(req: NextRequest) {
  if (!requireAdminRequest(req)) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  let body: { action?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  if (body.action === 'purge_expired') {
    const db = getDb();
    const settings = getSystemSettings(db);
    const result = purgeExpiredRetentionRecords(db, settings.retention_days);
    return NextResponse.json({ ok: true, ...result });
  }

  return NextResponse.json({ error: 'عملیات نامعتبر است.' }, { status: 400 });
}
