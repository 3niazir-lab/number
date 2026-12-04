import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { getDb, importNotVerifiedBatch, listCampaigns } from '@/lib/server/db';
import { buildSingleColumnXlsxBuffer } from '@/lib/server/xlsx';
import { jsonErrorResponse } from '@/lib/server/logger';
import {
  generatePhoneRange,
  type RangeGeneratorInput,
} from '@/lib/domain/generator';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    let body: {
      action?: 'export' | 'import_campaign';
      input?: RangeGeneratorInput;
      exportFormat?: 'xlsx' | 'csv' | 'txt';
      campaignId?: string;
    } = {};

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
    }

    if (!body.input) {
      return NextResponse.json(
        { error: 'پارامترهای تولید شماره ارسال نشده است.' },
        { status: 400 }
      );
    }

    const generated = generatePhoneRange(body.input);
    if (!generated.ok) {
      return NextResponse.json({ error: generated.error }, { status: 400 });
    }

    if (body.action === 'import_campaign') {
      const campaignId = (body.campaignId ?? '').trim();
      const db = await getDb();
      const campaigns = await listCampaigns(db);
      const target = campaigns.find((c) => c.id === campaignId);
      if (!target) {
        return NextResponse.json({ error: 'کمپین انتخاب‌شده یافت نشد.' }, { status: 404 });
      }

      const res = await importNotVerifiedBatch(db, {
        campaignId: target.id,
        phonesE164: generated.e164List,
        source: 'range_generator',
      });

      return NextResponse.json({
        ok: true,
        totalGenerated: generated.totalCount,
        insertedCount: res.insertedCount,
        alreadyExistsCount: res.alreadyExistsCount,
        assignedStatus: 'not_verified',
      });
    }

    // Default action: export generated numbers directly
    const format = body.exportFormat ?? 'csv';

    if (format === 'xlsx') {
      const buf = buildSingleColumnXlsxBuffer(
        'Generated Numbers',
        'Phone Number',
        generated.formatted
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="generated-numbers.xlsx"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (format === 'txt') {
      return new NextResponse(generated.formatted.join('\n'), {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': 'attachment; filename="generated-numbers.txt"',
          'Cache-Control': 'no-store',
        },
      });
    }

    const csvContent = ['phone_number', ...generated.formatted].join('\r\n');
    return new NextResponse(csvContent, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="generated-numbers.csv"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'POST /api/generator',
      userMessage: 'خطا در پردازش یا ثبت شماره‌های تولیدشده.',
      error: err,
    });
  }
}
