import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { createCampaign, getDb, listCampaigns } from '@/lib/server/db';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  const db = await getDb();
  const campaigns = await listCampaigns(db);
  return NextResponse.json({ campaigns });
}

export async function POST(req: NextRequest) {
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  let body: { name?: string; code?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const name = (body.name ?? '').trim();
  if (name.length < 3 || name.length > 120) {
    return NextResponse.json(
      { error: 'نام کمپین باید بین ۳ تا ۱۲۰ کاراکتر باشد.' },
      { status: 400 }
    );
  }

  try {
    const db = await getDb();
    const campaign = await createCampaign(db, name, body.code);
    return NextResponse.json({ campaign }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return NextResponse.json(
        { error: 'کد کمپین تکراری است. لطفاً کد دیگری انتخاب کنید.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'خطا در ایجاد کمپین.' }, { status: 500 });
  }
}
