import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { getDb, listVerifiedNumbers } from '@/lib/server/db';
import { jsonErrorResponse } from '@/lib/server/logger';
import { maskPhoneE164 } from '@/lib/domain/phone';
import type { PhoneVerificationStatus } from '@/lib/domain/types';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    const sp = req.nextUrl.searchParams;
    const search = sp.get('search') ?? '';
    const statusParam = sp.get('status') ?? 'all';
    const campaignId = sp.get('campaignId') ?? 'all';
    const reveal = sp.get('reveal') === '1';
    const limit = Number(sp.get('limit') ?? 50);
    const offset = Number(sp.get('offset') ?? 0);

    const status: PhoneVerificationStatus | 'all' =
      statusParam === 'telegram_confirmed' || statusParam === 'not_verified'
        ? statusParam
        : 'all';

    const db = await getDb();
    const result = await listVerifiedNumbers(db, {
      search,
      status,
      campaignId,
      limit: Number.isFinite(limit) ? limit : 50,
      offset: Number.isFinite(offset) ? offset : 0,
    });

    return NextResponse.json({
      total: result.total,
      items: result.items.map((item) => ({
        id: item.id,
        phone_display: reveal ? item.phone_e164 : maskPhoneE164(item.phone_e164),
        phone_masked: maskPhoneE164(item.phone_e164),
        campaign_id: item.campaign_id,
        campaign_name: item.campaign_name,
        campaign_code: item.campaign_code,
        status: item.status,
        consent_at: item.consent_at,
        source: item.source,
        created_at: item.created_at,
      })),
    });
  } catch (err) {
    return jsonErrorResponse({
      source: 'database',
      route: 'GET /api/numbers',
      userMessage: 'خطا در دریافت فهرست شماره‌ها.',
      error: err,
    });
  }
}
