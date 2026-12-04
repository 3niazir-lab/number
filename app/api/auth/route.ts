import { NextRequest, NextResponse } from 'next/server';
import { getSetting, setSetting } from '@/lib/db';
import {
  hashPasswordScrypt,
  verifyPasswordScrypt,
  signToken,
  timingSafeEqualString,
  verifyToken,
  extractBearerToken,
} from '@/lib/auth';

export async function GET(req: NextRequest) {
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const claimedHash = getSetting('admin_password_hash');

  const token = extractBearerToken(req.headers.get('authorization'));
  const authenticated = Boolean(token && verifyToken(token, 'admin'));

  return NextResponse.json({
    envPasscodeActive: Boolean(envPasscode),
    adminClaimed: Boolean(claimedHash),
    needsClaim: !envPasscode && !claimedHash,
    authenticated,
  });
}

export async function POST(req: NextRequest) {
  let body: { action?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const action = body.action;
  const password = typeof body.password === 'string' ? body.password.trim() : '';

  if (!password || password.length < 6) {
    return NextResponse.json(
      { error: 'رمز عبور باید حداقل ۶ کاراکتر باشد.' },
      { status: 400 }
    );
  }

  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const claimedHash = getSetting('admin_password_hash');

  if (action === 'claim') {
    if (envPasscode || claimedHash) {
      return NextResponse.json(
        { error: 'رمز عبور مدیر قبلاً تنظیم شده است. لطفاً وارد شوید.' },
        { status: 409 }
      );
    }
    const hash = hashPasswordScrypt(password);
    setSetting('admin_password_hash', hash);

    const token = signToken({
      sub: 'admin',
      scope: 'admin',
      exp: Date.now() + 12 * 3600_000,
    });
    return NextResponse.json({ token, claimed: true });
  }

  if (action === 'login') {
    let valid = false;
    if (envPasscode) {
      valid = timingSafeEqualString(password, envPasscode);
    } else if (claimedHash) {
      valid = verifyPasswordScrypt(password, claimedHash);
    } else {
      return NextResponse.json(
        { error: 'ابتدا باید رمز عبور مدیر را برای اولین بار تعریف کنید.' },
        { status: 400 }
      );
    }

    if (!valid) {
      return NextResponse.json({ error: 'رمز عبور نادرست است.' }, { status: 401 });
    }

    const token = signToken({
      sub: 'admin',
      scope: 'admin',
      exp: Date.now() + 12 * 3600_000,
    });
    return NextResponse.json({ token });
  }

  return NextResponse.json({ error: 'عملیات نامعتبر است.' }, { status: 400 });
}
