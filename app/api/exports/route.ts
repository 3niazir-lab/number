import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import { signToken } from '@/lib/auth';
import {
  createExportJobRecord,
  estimateQueueAndExportDuration,
  getConfirmedPhonesForExport,
  listCampaigns,
  listExportJobs,
  type ExportFormat,
} from '@/lib/db';

const ALLOWED_FORMATS: ExportFormat[] = ['xlsx', 'csv', 'txt', 'report_csv'];

export async function GET(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const jobs = listExportJobs();
  const confirmedCount = getConfirmedPhonesForExport(null).length;
  const estimate = estimateQueueAndExportDuration(confirmedCount);

  return NextResponse.json({
    jobs,
    confirmedCount,
    estimate,
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  let body: { format?: ExportFormat; campaignId?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const format = body.format;
  if (!format || !ALLOWED_FORMATS.includes(format)) {
    return NextResponse.json({ error: 'فرمت خروجی نامعتبر است.' }, { status: 400 });
  }

  const campaignId = body.campaignId && body.campaignId !== 'all' ? body.campaignId : null;

  let recordCount = 0;
  if (format === 'report_csv') {
    const campaigns = listCampaigns();
    recordCount = campaignId
      ? campaigns.filter((c) => c.id === campaignId).length
      : campaigns.length;
  } else {
    recordCount = getConfirmedPhonesForExport(campaignId).length;
  }

  const job = createExportJobRecord({
    campaignId,
    format,
    recordCount,
  });

  const downloadToken = signToken({
    sub: 'admin',
    scope: 'export_download',
    resourceId: job.id,
    exp: Date.now() + 15 * 60_000,
  });

  return NextResponse.json(
    {
      job,
      downloadUrl: `/api/exports/${job.id}/download?token=${encodeURIComponent(downloadToken)}`,
      estimate: estimateQueueAndExportDuration(recordCount),
    },
    { status: 201 }
  );
}
