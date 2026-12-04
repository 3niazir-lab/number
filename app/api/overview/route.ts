import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import {
  getDb,
  getSystemSettings,
  listCampaigns,
  listExportJobs,
  listVerifiedNumbers,
} from '@/lib/server/db';
import { jsonErrorResponse } from '@/lib/server/logger';
import { maskPhoneE164 } from '@/lib/domain/phone';
import { estimateQueueProcessing } from '@/lib/domain/exports';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    const db = await getDb();
    const [campaigns, recent, exportsList, settings] = await Promise.all([
      listCampaigns(db),
      listVerifiedNumbers(db, { limit: 8, offset: 0 }),
      listExportJobs(db),
      getSystemSettings(db),
    ]);

    let confirmedTotal = 0;
    let notVerifiedTotal = 0;
    let collectingCount = 0;

    for (const c of campaigns) {
      confirmedTotal += c.confirmed_count;
      notVerifiedTotal += c.not_verified_count;
      if (c.status === 'collecting') collectingCount += 1;
    }

    const queuedExports = exportsList.filter(
      (e) => e.status === 'queued' || e.status === 'processing'
    ).length;

    const estimate = estimateQueueProcessing(queuedExports * 100, confirmedTotal);

    return NextResponse.json({
      summary: {
        confirmedTotal,
        notVerifiedTotal,
        totalRecords: confirmedTotal + notVerifiedTotal,
        collectingCampaigns: collectingCount,
        totalCampaigns: campaigns.length,
      },
      campaigns,
      recentNumbers: recent.items.map((item) => ({
        id: item.id,
        phone_masked: maskPhoneE164(item.phone_e164),
        campaign_id: item.campaign_id,
        campaign_name: item.campaign_name,
        campaign_code: item.campaign_code,
        status: item.status,
        consent_at: item.consent_at,
        source: item.source,
        created_at: item.created_at,
      })),
      estimate,
      settings,
    });
  } catch (err) {
    return jsonErrorResponse({
      source: 'database',
      route: 'GET /api/overview',
      userMessage: 'خطا در بارگذاری اطلاعات داشبورد.',
      error: err,
    });
  }
}
