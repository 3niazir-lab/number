import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { createCampaign, getDb, listCampaigns } from '@/lib/server/db';
import { jsonErrorResponse } from '@/lib/server/logger';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    const db = await getDb();
    const campaigns = await listCampaigns(db);
    return NextResponse.json({ campaigns });
  } catch (err) {
    return jsonErrorResponse({
      source: 'database',
      route: 'GET /api/campaigns',
      userMessage: 'خطا در دریافت فهرست کمپین‌ها.',
      error: err,
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    let body: { name?: string; code?: string; targetCount?: number | null } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
    }

    const name = (body.name ?? '').trim();
    if (name.length < 3 || name.length > 120) {
      return NextResponse.json(
        { error: 'نام کمپین باید بین ۳ تا ۱۲۰ کاراکتر باشد.' },
        { status: 400 }
      );
    }

    let targetCount: number | null = null;
    if (body.targetCount !== undefined && body.targetCount !== null) {
      const parsed = Math.floor(Number(body.targetCount));
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10_000_000) {
        return NextResponse.json(
          { error: 'هدف تعداد کمپین باید عددی معتبر بین ۱ تا ۱۰٬۰۰۰٬۰۰۰ باشد.' },
          { status: 400 }
        );
      }
      targetCount = parsed;
    }

    const db = await getDb();
    try {
      const campaign = await createCampaign(db, name, body.code, targetCount);
      return NextResponse.json({ campaign }, { status: 201 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE')) {
        return NextResponse.json(
          { error: 'کد کمپین تکراری است. لطفاً کد دیگری انتخاب کنید.' },
          { status: 409 }
        );
      }
      return jsonErrorResponse({
        db,
        source: 'database',
        route: 'POST /api/campaigns',
        userMessage: 'خطا در ایجاد کمپین.',
        error: err,
      });
    }
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'POST /api/campaigns',
      userMessage: 'خطا در ثبت کمپین جدید.',
      error: err,
    });
  }
}
