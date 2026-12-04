import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import { getDb } from '@/lib/db';
import { normalizeToE164 } from '@/lib/phone';

export async function POST(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  let body: { campaignId?: string; step?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const db = getDb();
  const campaignFilter =
    body.campaignId && body.campaignId !== 'all' ? body.campaignId : null;

  const rows = (
    campaignFilter
      ? db
          .prepare(
            'SELECT phone_e164, status FROM phone_records WHERE campaign_id = ?'
          )
          .all(campaignFilter)
      : db.prepare('SELECT phone_e164, status FROM phone_records').all()
  ) as Array<{ phone_e164: string; status: string }>;

  let validE164Count = 0;
  let invalidE164Count = 0;
  let confirmedCount = 0;
  let notVerifiedCount = 0;
  const seen = new Set<string>();
  let duplicateCount = 0;

  for (const row of rows) {
    const norm = normalizeToE164(row.phone_e164);
    if (norm && norm === row.phone_e164) {
      validE164Count++;
    } else {
      invalidE164Count++;
    }

    if (seen.has(row.phone_e164)) {
      duplicateCount++;
    } else {
      seen.add(row.phone_e164);
    }

    if (row.status === 'telegram_confirmed') {
      confirmedCount++;
    } else {
      notVerifiedCount++;
    }
  }

  return NextResponse.json({
    ok: true,
    totalScanned: rows.length,
    validE164Count,
    invalidE164Count,
    duplicateCount,
    confirmedCount,
    notVerifiedCount,
    checkedAt: new Date().toISOString(),
  });
}
