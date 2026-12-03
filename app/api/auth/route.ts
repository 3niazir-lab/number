import { NextRequest, NextResponse } from 'next/server';
import {
  claimInitialAdminPasscode,
  getAuthMode,
  requireAdminRequest,
  revokeSessionToken,
  verifyAdminPasscode,
} from '@/lib/server/auth';
import { parseBearerToken } from '@/lib/domain/auth';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const mode = await getAuthMode();
  const authenticated = await requireAdminRequest(req);
  return NextResponse.json({ mode, authenticated });
}

export async function POST(req: NextRequest) {
  let body: { action?: string; passcode?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  const action = body.action;

  if (action === 'logout') {
    const token = parseBearerToken(req.headers.get('authorization'));
    await revokeSessionToken(token);
    return NextResponse.json({ ok: true });
  }

  if (action === 'claim') {
    const res = await claimInitialAdminPasscode(body.passcode ?? '');
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ token: res.token, mode: 'login_required' });
  }

  if (action === 'login') {
    const res = await verifyAdminPasscode(body.passcode ?? '');
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ token: res.token, mode: 'login_required' });
  }

  return NextResponse.json({ error: 'عملیات پشتیبانی نمی‌شود.' }, { status: 400 });
}
