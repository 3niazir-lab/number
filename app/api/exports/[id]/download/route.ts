import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { getDb, getExportJobForDownload } from '@/lib/server/db';
import { readSavedExportArtifact } from '@/lib/server/excel';
import { jsonErrorResponse } from '@/lib/server/logger';

export const runtime = 'nodejs';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    const { id } = await context.params;
    const token = req.nextUrl.searchParams.get('token') ?? '';

    const db = await getDb();
    const job = await getExportJobForDownload(db, id);
    if (!job || !job.r2_object_key) {
      return NextResponse.json({ error: 'فایل خروجی یافت نشد.' }, { status: 404 });
    }

    if (!token || !safeEqual(token, job.download_token)) {
      return NextResponse.json({ error: 'لینک دانلود نامعتبر است.' }, { status: 403 });
    }

    if (new Date(job.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: 'اعتبار لینک دانلود منقضی شده است.' }, { status: 410 });
    }

    const fileBytes = await readSavedExportArtifact({
      db,
      exportId: job.id,
      fileKey: job.r2_object_key,
    });
    if (!fileBytes) {
      return NextResponse.json({ error: 'فایل خروجی در سرور موجود نیست.' }, { status: 404 });
    }

    const ext =
      job.format === 'xlsx' ? 'xlsx' : job.format === 'txt' ? 'txt' : 'csv';
    const contentType =
      job.format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : job.format === 'txt'
        ? 'text/plain; charset=utf-8'
        : 'text/csv; charset=utf-8';

    return new NextResponse(new Uint8Array(fileBytes), {
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="telegram-${job.format}-${job.id.slice(0, 8)}.${ext}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'GET /api/exports/[id]/download',
      userMessage: 'خطا در دانلود فایل خروجی.',
      error: err,
    });
  }
}
