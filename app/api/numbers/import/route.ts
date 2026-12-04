import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import { parseSpreadsheetImport } from '@/lib/export-formats';
import { insertPendingNumbersBatch, listCampaigns } from '@/lib/db';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'ارسال فایل به صورت FormData الزامی است.' }, { status: 400 });
  }

  const file = formData.get('file');
  const campaignId = String(formData.get('campaignId') || '').trim();
  const previewOnly = String(formData.get('previewOnly') || '') === '1';

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'لطفاً یک فایل اکسل (XLSX) یا CSV انتخاب کنید.' }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: 'فایل انتخاب‌شده خالی است.' }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: 'حداکثر حجم فایل ۱۰ مگابایت است.' }, { status: 400 });
  }

  let parsed;
  try {
    const arrayBuffer = await file.arrayBuffer();
    parsed = parseSpreadsheetImport(new Uint8Array(arrayBuffer), file.name);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'خطا در خواندن فایل اکسل.';
    return NextResponse.json({ error: message }, { status: 400 });
  }

  if (parsed.validNumbers.length === 0) {
    return NextResponse.json(
      { error: 'هیچ شماره تلفن معتبری در فایل یافت نشد.' },
      { status: 400 }
    );
  }

  if (previewOnly) {
    return NextResponse.json({
      previewOnly: true,
      validCount: parsed.validNumbers.length,
      duplicateInFile: parsed.duplicateInFile,
      invalidRows: parsed.invalidRows,
      totalRowsScanned: parsed.totalRowsScanned,
      sample: parsed.validNumbers.slice(0, 10),
    });
  }

  const campaigns = listCampaigns();
  if (!campaigns.some((c) => c.id === campaignId)) {
    return NextResponse.json({ error: 'کمپین انتخاب‌شده معتبر نیست.' }, { status: 400 });
  }

  const summary = insertPendingNumbersBatch(campaignId, parsed.validNumbers, 'excel_import');

  return NextResponse.json({
    ok: true,
    statusAssigned: 'not_verified',
    duplicateInFile: parsed.duplicateInFile,
    invalidRows: parsed.invalidRows,
    totalRowsScanned: parsed.totalRowsScanned,
    ...summary,
  });
}
