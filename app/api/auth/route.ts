import { NextRequest, NextResponse } from 'next/server';
import {
  claimInitialAdminPasscode,
  getAuthMode,
  requireAdminRequest,
  revokeSessionToken,
  verifyAdminPasscode,
} from '@/lib/server/auth';
import { jsonErrorResponse } from '@/lib/server/logger';
import { parseBearerToken } from '@/lib/domain/auth';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const mode = await getAuthMode();
    const authenticated = await requireAdminRequest(req);
    return NextResponse.json({ mode, authenticated });
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'GET /api/auth',
      userMessage: 'خطا در بررسی وضعیت احراز هویت.',
      error: err,
    });
  }
}

export async function POST(req: NextRequest) {
  try {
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
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'POST /api/auth',
      userMessage: 'خطا در پردازش ورود مدیر.',
      error: err,
    });
  }
}
