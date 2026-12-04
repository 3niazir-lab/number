import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import {
  getAppSettingsView,
  getSetting,
  recordTelegramConsentShare,
  runRetentionCleanup,
  setSetting,
} from '@/lib/db';
import { redactPhoneForLog, validateTelegramWebhookUpdate, type TelegramUpdatePayload } from '@/lib/telegram';
import { hashPasswordScrypt } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const origin = req.nextUrl.origin || 'https://example.workers.dev';
  return NextResponse.json({ settings: getAppSettingsView(origin) });
}

export async function PATCH(req: NextRequest) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  let body: {
    action?: 'save' | 'purge_retention' | 'test_webhook_consent';
    botUsername?: string;
    botToken?: string;
    webhookSecret?: string;
    adminChatId?: string;
    adminPasscode?: string;
    retentionDays?: number;
    testPhone?: string;
    testSenderUserId?: number;
    testContactUserId?: number;
    testCampaignCode?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  const origin = req.nextUrl.origin || 'https://example.workers.dev';

  if (body.action === 'purge_retention') {
    const days = Number.parseInt(getSetting('retention_days') || '90', 10) || 90;
    const purged = runRetentionCleanup(days);
    return NextResponse.json({
      purged,
      settings: getAppSettingsView(origin),
    });
  }

  if (body.action === 'test_webhook_consent') {
    const updatePayload: TelegramUpdatePayload = {
      update_id: Math.floor(Date.now() / 100),
      message: {
        from: { id: Number(body.testSenderUserId ?? 77112233) },
        contact: {
          phone_number: String(body.testPhone || ''),
          user_id: Number(body.testContactUserId ?? 77112233),
        },
      },
    };
    const validation = validateTelegramWebhookUpdate(updatePayload);
    if (!validation.valid || !validation.phoneE164 || !validation.updateId) {
      const reasonMessages: Record<string, string> = {
        not_own_contact: 'رد شد: شناسه فرستنده با شناسه مالک شماره تماس مطابقت ندارد (اشتراک‌گذاری شماره دیگران مجاز نیست).',
        invalid_phone: 'رد شد: شماره تلفن ارسالی معتبر نیست.',
        missing_contact: 'رد شد: اطلاعات مخاطب ارسال نشده است.',
      };
      return NextResponse.json(
        {
          accepted: false,
          reason: validation.reason,
          message: reasonMessages[validation.reason || ''] || 'پیام وب‌هوک نامعتبر بود.',
        },
        { status: 422 }
      );
    }

    const res = recordTelegramConsentShare({
      updateId: validation.updateId,
      phoneE164: validation.phoneE164,
      campaignCode: body.testCampaignCode || null,
    });

    console.info(
      JSON.stringify({
        event: 'telegram_consent_test',
        maskedPhone: redactPhoneForLog(validation.phoneE164),
        result: res.status,
      })
    );

    return NextResponse.json({
      accepted: true,
      maskedPhone: redactPhoneForLog(validation.phoneE164),
      result: res.status,
    });
  }

  if (typeof body.adminPasscode === 'string' && body.adminPasscode.trim().length > 0) {
    if (body.adminPasscode.trim().length < 6) {
      return NextResponse.json(
        { error: 'رمز عبور مدیر (ADMIN_PASSCODE) باید حداقل ۶ کاراکتر باشد.' },
        { status: 400 }
      );
    }
    setSetting('admin_password_hash', hashPasswordScrypt(body.adminPasscode.trim()));
  }
  if (typeof body.botUsername === 'string' && body.botUsername.trim()) {
    setSetting('bot_username', body.botUsername.trim().replace(/^@/, ''));
  }
  if (typeof body.botToken === 'string' && body.botToken.trim()) {
    setSetting('telegram_bot_token', body.botToken.trim());
  }
  if (typeof body.webhookSecret === 'string' && body.webhookSecret.trim()) {
    setSetting('telegram_webhook_secret', body.webhookSecret.trim());
  }
  if (typeof body.adminChatId === 'string') {
    setSetting('admin_chat_id', body.adminChatId.trim());
  }
  if (typeof body.retentionDays === 'number' && body.retentionDays >= 1 && body.retentionDays <= 3650) {
    setSetting('retention_days', String(Math.round(body.retentionDays)));
  }

  return NextResponse.json({ settings: getAppSettingsView(origin) });
}
