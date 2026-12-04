import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { getRuntimeEnvVar } from '@/lib/server/cf-env';
import {
  getDb,
  getSystemSettings,
  purgeExpiredRetentionRecords,
  updateSystemSettings,
} from '@/lib/server/db';
import { jsonErrorResponse, recordAppError } from '@/lib/server/logger';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }
    const db = await getDb();
    return NextResponse.json({ settings: await getSystemSettings(db) });
  } catch (err) {
    return jsonErrorResponse({
      source: 'database',
      route: 'GET /api/settings',
      userMessage: 'خطا در دریافت تنظیمات.',
      error: err,
    });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    let body: {
      bot_username?: string;
      admin_chat_id?: string;
      retention_days?: number;
      notify_on_complete?: boolean;
    } = {};

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }

    const db = await getDb();
    const settings = await updateSystemSettings(db, body);
    return NextResponse.json({ settings });
  } catch (err) {
    return jsonErrorResponse({
      source: 'database',
      route: 'PATCH /api/settings',
      userMessage: 'خطا در ذخیره تنظیمات.',
      error: err,
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    let body: { action?: string } = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }

    const db = await getDb();

    if (body.action === 'purge_expired') {
      const settings = await getSystemSettings(db);
      const result = await purgeExpiredRetentionRecords(db, settings.retention_days);
      return NextResponse.json({ ok: true, ...result });
    }

    if (body.action === 'test_telegram') {
      const settings = await getSystemSettings(db);
      const botToken = await getRuntimeEnvVar('TELEGRAM_BOT_TOKEN');
      if (!botToken) {
        return NextResponse.json(
          { error: 'متغیر TELEGRAM_BOT_TOKEN در تنظیمات سرور کلودفلر مقداردهی نشده است.' },
          { status: 400 }
        );
      }
      if (!settings.admin_chat_id) {
        return NextResponse.json(
          { error: 'ابتدا شناسه چت ادمین (Admin Chat ID) را وارد و ذخیره کنید.' },
          { status: 400 }
        );
      }

      const tgRes = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: settings.admin_chat_id,
            text: '✅ پیام آزمایشی اتصال سامانه مدیریت شماره‌های تلگرام با موفقیت ارسال شد.',
          }),
        }
      );

      if (!tgRes.ok) {
        const tgBody = await tgRes.text().catch(() => '');
        await recordAppError({
          db,
          source: 'telegram_api',
          level: 'error',
          route: 'POST /api/settings (test_telegram)',
          statusCode: tgRes.status,
          message: 'ارسال پیام آزمایشی تلگرام ناموفق بود.',
          details: tgBody,
        });
        return NextResponse.json(
          {
            error: `تلگرام خطای ${tgRes.status} برگرداند. جزئیات در صفحه گزارش خطا ثبت شد.`,
            details: tgBody.slice(0, 200),
          },
          { status: 502 }
        );
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'عملیات نامعتبر است.' }, { status: 400 });
  } catch (err) {
    return jsonErrorResponse({
      source: 'server_api',
      route: 'POST /api/settings',
      userMessage: 'خطا در اجرای عملیات تنظیمات.',
      error: err,
    });
  }
}
