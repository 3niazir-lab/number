import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import { getOverviewMetrics, listCampaigns, getAppSettingsView } from '@/lib/db';

export async function GET(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const origin = req.nextUrl.origin || 'https://example.workers.dev';
  const metrics = getOverviewMetrics();
  const campaigns = listCampaigns();
  const settings = getAppSettingsView(origin);

  return NextResponse.json({
    metrics,
    campaigns,
    settings,
  });
}
