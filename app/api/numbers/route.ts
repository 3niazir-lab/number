import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import {
  queryPhoneRecords,
  type PhoneRecordSource,
  type PhoneVerificationStatus,
} from '@/lib/db';

export async function GET(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const sp = req.nextUrl.searchParams;
  const search = sp.get('search') || '';
  const status = (sp.get('status') || 'all') as 'all' | PhoneVerificationStatus;
  const campaignId = sp.get('campaignId') || 'all';
  const source = (sp.get('source') || 'all') as 'all' | PhoneRecordSource;
  const revealFull = sp.get('reveal') === '1';
  const limit = Number.parseInt(sp.get('limit') || '100', 10) || 100;
  const offset = Number.parseInt(sp.get('offset') || '0', 10) || 0;

  const result = queryPhoneRecords({
    search,
    status,
    campaignId,
    source,
    revealFull,
    limit,
    offset,
  });

  return NextResponse.json(result);
}
