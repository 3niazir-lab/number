import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import {
  createExportJobRecord,
  getConfirmedNumbersForExport,
  getDb,
  listCampaigns,
  listExportJobs,
} from '@/lib/server/db';
import { buildAndSaveExportArtifact } from '@/lib/server/excel';
import { jsonErrorResponse } from '@/lib/server/logger';
import { estimateQueueProcessing } from '@/lib/domain/exports';
import type { ExportFormat } from '@/lib/domain/types';

export const runtime = 'nodejs';

const ALLOWED_FORMATS: ExportFormat[] = ['xlsx', 'csv', 'txt', 'csv_report'];

export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    const db = await getDb();
    const [exportsList, confirmed] = await Promise.all([
      listExportJobs(db),
      getConfirmedNumbersForExport(db, 'all'),
    ]);
    const estimate = estimateQueueProcessing(0, confirmed.length);

    return NextResponse.json({
      exports: exportsList,
      confirmedTotal: confirmed.length,
      estimate,
    });
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'GET /api/exports',
      userMessage: 'خطا در دریافت فهرست خروجی‌ها.',
      error: err,
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    let body: { format?: ExportFormat; campaignId?: string | null } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }

    const format = body.format;
    if (!format || !ALLOWED_FORMATS.includes(format)) {
      return NextResponse.json({ error: 'فرمت خروجی معتبر نیست.' }, { status: 400 });
    }

    const campaignId =
      body.campaignId && body.campaignId !== 'all' ? body.campaignId : null;

    const db = await getDb();
    const [campaigns, confirmedRecords] = await Promise.all([
      listCampaigns(db),
      getConfirmedNumbersForExport(db, campaignId),
    ]);

    if (format !== 'csv_report' && confirmedRecords.length === 0) {
      return NextResponse.json(
        {
          error:
            'هیچ شماره تایید شده (telegram_confirmed) برای خروجی گرفتن وجود ندارد. شماره‌های تایید نشده صادر نمی‌شوند.',
        },
        { status: 400 }
      );
    }

    const exportId = crypto.randomUUID();
    const downloadToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();

    const scopedCampaigns = campaignId
      ? campaigns.filter((c) => c.id === campaignId)
      : campaigns;
    const expectedExtension =
      format === 'xlsx' ? 'xlsx' : format === 'txt' ? 'txt' : 'csv';
    const expectedRecordCount =
      format === 'csv_report' ? scopedCampaigns.length : confirmedRecords.length;
    const expectedFileKey = `export_${exportId}.${expectedExtension}`;

    const job = await createExportJobRecord(db, {
      id: exportId,
      campaignId,
      format,
      recordCount: expectedRecordCount,
      r2ObjectKey: expectedFileKey,
      downloadToken,
      expiresAt,
    });

    try {
      await buildAndSaveExportArtifact({
        db,
        exportId,
        format,
        confirmedRecords,
        campaigns: scopedCampaigns,
      });
    } catch (artifactErr) {
      await db
        .run('DELETE FROM export_jobs WHERE id = ?', exportId)
        .catch(() => undefined);
      throw artifactErr;
    }

    return NextResponse.json({
      job,
      downloadUrl: `/api/exports/${exportId}/download?token=${downloadToken}`,
    });
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'POST /api/exports',
      userMessage: 'خطا در تولید فایل خروجی.',
      error: err,
    });
  }
}
