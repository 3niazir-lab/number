import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import { createCampaign, listCampaigns } from '@/lib/db';

export async function GET(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json({ campaigns: listCampaigns() });
}

export async function POST(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  let body: { name?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'ساختار درخواست نامعتبر است.' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name.length < 3 || name.length > 120) {
    return NextResponse.json(
      { error: 'نام کمپین باید بین ۳ تا ۱۲۰ کاراکتر باشد.' },
      { status: 400 }
    );
  }

  try {
    const campaign = createCampaign(name, body.code);
    return NextResponse.json({ campaign }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error && err.message.includes('UNIQUE')
      ? 'کد کمپین تکراری است. لطفاً کد دیگری انتخاب کنید.'
      : 'خطا در ایجاد کمپین.';
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
