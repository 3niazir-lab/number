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
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }
  const db = await getDb();
  return NextResponse.json({ settings: await getSystemSettings(db) });
}

export async function PATCH(req: NextRequest) {
  if (!(await requireAdminRequest(req))) {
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

  const db = await getDb();
  const settings = await updateSystemSettings(db, body);
  return NextResponse.json({ settings });
}

export async function POST(req: NextRequest) {
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  let body: { action?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  if (body.action === 'purge_expired') {
    const db = await getDb();
    const settings = await getSystemSettings(db);
    const result = await purgeExpiredRetentionRecords(db, settings.retention_days);
    return NextResponse.json({ ok: true, ...result });
  }

  return NextResponse.json({ error: 'عملیات نامعتبر است.' }, { status: 400 });
}
