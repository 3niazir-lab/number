import { NextRequest, NextResponse } from 'next/server';
import { extractBearerToken, verifyToken } from './auth';

export function requireAdminAuth(req: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
  const token = extractBearerToken(req.headers.get('authorization'));
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'احراز هویت مدیر الزامی است.' }, { status: 401 }),
    };
  }
  const verified = verifyToken(token, 'admin');
  if (!verified) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'نشست کاربری نامعتبر یا منقضی شده است.' }, { status: 401 }),
    };
  }
  return { ok: true };
}
