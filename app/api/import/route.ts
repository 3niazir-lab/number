import { NextRequest, NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { requireAdminRequest } from '@/lib/server/auth';
import { getDb, importNotVerifiedBatch, listCampaigns } from '@/lib/server/db';
import { extractPhoneColumnFromFile } from '@/lib/server/excel';
import { deduplicatePhoneNumbers } from '@/lib/domain/phone';

export const runtime = 'nodejs';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export async function GET(req: NextRequest) {
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  const format = req.nextUrl.searchParams.get('template') === 'csv' ? 'csv' : 'xlsx';
  if (format === 'csv') {
    const csv = '\uFEFFphone_e164\r\n+989120001122\r\n09350003344\r\n';
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="customer-import-template.csv"',
      },
    });
  }

  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Customer List');
  sheet.columns = [{ header: 'Phone Number', key: 'phone', width: 22 }];
  sheet.addRow({ phone: '+989120001122' });
  sheet.addRow({ phone: '09350003344' });
  sheet.getRow(1).font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();

  return new NextResponse(Buffer.from(buf), {
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="customer-import-template.xlsx"',
    },
  });
}

export async function POST(req: NextRequest) {
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: 'فرمت فرم ارسالی نامعتبر است.' },
      { status: 400 }
    );
  }

  const file = formData.get('file');
  const campaignId = String(formData.get('campaignId') ?? '').trim();

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'فایل اکسل یا CSV انتخاب نشده است.' },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: 'حجم فایل باید بین ۱ بایت تا ۱۰ مگابایت باشد.' },
      { status: 400 }
    );
  }

  const lowerName = file.name.toLowerCase();
  if (
    !lowerName.endsWith('.xlsx') &&
    !lowerName.endsWith('.csv') &&
    !lowerName.endsWith('.txt')
  ) {
    return NextResponse.json(
      { error: 'فقط فایل‌های با پسوند xlsx، csv یا txt مجاز هستند.' },
      { status: 400 }
    );
  }

  const db = await getDb();
  const campaigns = await listCampaigns(db);
  const targetCampaign = campaigns.find((c) => c.id === campaignId);
  if (!targetCampaign) {
    return NextResponse.json(
      { error: 'کمپین انتخاب شده یافت نشد.' },
      { status: 404 }
    );
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const rawPhones = await extractPhoneColumnFromFile(file.name, buffer);

    if (rawPhones.length === 0) {
      return NextResponse.json(
        { error: 'هیچ ردیف شماره‌ای در فایل یافت نشد.' },
        { status: 400 }
      );
    }

    const dedup = deduplicatePhoneNumbers(rawPhones);
    const source = lowerName.endsWith('.xlsx') ? 'excel_import' : 'csv_import';

    const dbResult = await importNotVerifiedBatch(db, {
      campaignId: targetCampaign.id,
      phonesE164: dedup.validUnique,
      source,
    });

    return NextResponse.json({
      ok: true,
      campaignId: targetCampaign.id,
      totalRows: dedup.totalProcessed,
      insertedCount: dbResult.insertedCount,
      duplicateCount: dedup.duplicateCount + dbResult.alreadyExistsCount,
      invalidCount: dedup.invalidCount,
      assignedStatus: 'not_verified',
    });
  } catch {
    return NextResponse.json(
      { error: 'خواندن فایل اکسل یا CSV با خطا مواجه شد.' },
      { status: 400 }
    );
  }
}
