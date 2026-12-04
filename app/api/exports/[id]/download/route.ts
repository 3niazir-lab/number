import { NextRequest, NextResponse } from 'next/server';
import { extractBearerToken, verifyToken } from '@/lib/auth';
import {
  getConfirmedPhonesForExport,
  getExportJob,
  listCampaigns,
} from '@/lib/db';
import {
  buildCampaignReportCsv,
  buildCsvExport,
  buildTxtExport,
  buildXlsxExport,
} from '@/lib/export-formats';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  const queryToken = req.nextUrl.searchParams.get('token');
  const bearerToken = extractBearerToken(req.headers.get('authorization'));

  let authorized = false;
  if (queryToken) {
    const parsed = verifyToken(queryToken, 'export_download');
    if (parsed && parsed.resourceId === id) {
      authorized = true;
    }
  } else if (bearerToken) {
    const parsed = verifyToken(bearerToken, 'admin');
    if (parsed) authorized = true;
  }

  if (!authorized) {
    return NextResponse.json({ error: 'لینک دانلود نامعتبر یا منقضی شده است.' }, { status: 401 });
  }

  const job = getExportJob(id);
  if (!job) {
    return NextResponse.json({ error: 'فایل خروجی یافت نشد.' }, { status: 404 });
  }
  if (job.status === 'expired') {
    return NextResponse.json({ error: 'مهلت دانلود این فایل به پایان رسیده است.' }, { status: 410 });
  }

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (job.format === 'report_csv') {
    const campaigns = listCampaigns();
    const filtered = job.campaign_id
      ? campaigns.filter((c) => c.id === job.campaign_id)
      : campaigns;
    const csv = buildCampaignReportCsv(
      filtered.map((c) => ({
        campaignName: c.name,
        campaignCode: c.code,
        status: c.status,
        confirmedCount: c.confirmed_count,
        notVerifiedCount: c.not_verified_count,
        createdAt: c.created_at,
      }))
    );
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="campaign-report-${dateStamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const confirmedPhones = getConfirmedPhonesForExport(job.campaign_id);

  if (job.format === 'txt') {
    const txt = buildTxtExport(confirmedPhones);
    return new NextResponse(txt, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="verified-numbers-${dateStamp}.txt"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (job.format === 'csv') {
    const csv = buildCsvExport(confirmedPhones);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="verified-numbers-${dateStamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const xlsxBytes = buildXlsxExport(confirmedPhones);
  return new NextResponse(Buffer.from(xlsxBytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="verified-numbers-${dateStamp}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
