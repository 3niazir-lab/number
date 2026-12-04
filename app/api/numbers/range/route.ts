import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import { generatePhoneRange } from '@/lib/phone';
import { insertPendingNumbersBatch, listCampaigns } from '@/lib/db';

export async function POST(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  let body: {
    campaignId?: string;
    prefix?: string;
    startNumber?: string;
    endNumber?: string;
    previewOnly?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const rangeResult = generatePhoneRange({
    prefix: body.prefix || '',
    startNumber: body.startNumber || '',
    endNumber: body.endNumber || '',
    maxLimit: 10000,
  });

  if (!rangeResult.ok) {
    return NextResponse.json({ error: rangeResult.error }, { status: 400 });
  }

  if (body.previewOnly) {
    return NextResponse.json({
      previewOnly: true,
      totalCount: rangeResult.totalCount,
      sample: rangeResult.numbers.slice(0, 10),
    });
  }

  const campaignId = (body.campaignId || '').trim();
  const campaigns = listCampaigns();
  if (!campaigns.some((c) => c.id === campaignId)) {
    return NextResponse.json({ error: 'کمپین انتخاب‌شده معتبر نیست.' }, { status: 400 });
  }

  const summary = insertPendingNumbersBatch(campaignId, rangeResult.numbers, 'range_builder');

  return NextResponse.json({
    ok: true,
    statusAssigned: 'not_verified',
    ...summary,
  });
}
