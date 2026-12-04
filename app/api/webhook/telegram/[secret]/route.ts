import { NextRequest, NextResponse } from 'next/server';
import { getRuntimeEnvVar } from '@/lib/server/cf-env';
import {
  getDb,
  getSystemSettings,
  recordTelegramOptIn,
} from '@/lib/server/db';
import { jsonErrorResponse, recordAppError } from '@/lib/server/logger';
import {
  extractStartCampaignCode,
  type TelegramUpdatePayload,
  validateOwnContactUpdate,
  verifyWebhookSecretHeader,
} from '@/lib/domain/telegram';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ secret: string }> }
) {
  try {
    const { secret } = await context.params;
    const db = await getDb();
    const settings = await getSystemSettings(db);

    if (!secret || secret !== settings.webhook_secret_path) {
      await recordAppError({
        db,
        source: 'webhook',
        level: 'warn',
        route: 'POST /api/webhook/telegram/[secret]',
        statusCode: 403,
        message: 'مسیر وب‌هوک تلگرام با مقدار تنظیم‌شده مطابقت ندارد.',
      });
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const expectedToken = (await getRuntimeEnvVar('TELEGRAM_WEBHOOK_SECRET')) ?? '';
    if (expectedToken.length > 0) {
      const headerVal = req.headers.get('x-telegram-bot-api-secret-token');
      if (!verifyWebhookSecretHeader(headerVal, expectedToken)) {
        await recordAppError({
          db,
          source: 'webhook',
          level: 'warn',
          route: 'POST /api/webhook/telegram/[secret]',
          statusCode: 403,
          message: 'هدر x-telegram-bot-api-secret-token نامعتبر است.',
        });
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    let update: TelegramUpdatePayload;
    try {
      update = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const botToken = await getRuntimeEnvVar('TELEGRAM_BOT_TOKEN');

    if (update.message?.text?.startsWith('/start') && update.message.chat?.id) {
      const code = extractStartCampaignCode(update.message.text);
      if (botToken) {
        const tgRes = await fetch(
          `https://api.telegram.org/bot${botToken}/sendMessage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: update.message.chat.id,
              text:
                'برای تایید شماره تلفن خود در سامانه، فقط شماره تلفن شما (بدون نام یا شناسه تلگرام) ثبت می‌شود. ' +
                'در صورت تمایل دکمه «اشتراک‌گذاری شماره من» را بزنید. در هر زمان می‌توانید درخواست حذف دهید.' +
                (code ? `\nکد کمپین: ${code}` : ''),
              reply_markup: {
                keyboard: [[{ text: 'اشتراک‌گذاری شماره من', request_contact: true }]],
                resize_keyboard: true,
                one_time_keyboard: true,
              },
            }),
          }
        ).catch((e) => {
          void recordAppError({
            db,
            source: 'telegram_api',
            level: 'error',
            route: 'POST /api/webhook/telegram/[secret]',
            message: 'خطا در ارسال دکمه اشتراک شماره به کاربر تلگرام.',
            details: e,
          });
          return null;
        });

        if (tgRes && !tgRes.ok) {
          const errText = await tgRes.text().catch(() => '');
          await recordAppError({
            db,
            source: 'telegram_api',
            level: 'error',
            route: 'POST /api/webhook/telegram/[secret]',
            statusCode: tgRes.status,
            message: 'پاسخ ناموفق از Telegram sendMessage هنگام /start.',
            details: errText,
          });
        }
      }
      return NextResponse.json({ ok: true, action: 'prompted_contact_share' });
    }

    const validation = validateOwnContactUpdate(update);
    if (!validation.ok) {
      return NextResponse.json({
        ok: false,
        rejected_reason: validation.reason,
      });
    }

    const result = await recordTelegramOptIn(db, {
      updateId: validation.updateId,
      phoneE164: validation.phoneE164,
      campaignCode: validation.campaignCode,
    });

    return NextResponse.json({
      ok: true,
      status: result.status,
    });
  } catch (err) {
    return jsonErrorResponse({
      source: 'webhook',
      route: 'POST /api/webhook/telegram/[secret]',
      userMessage: 'خطا در پردازش وب‌هوک تلگرام.',
      error: err,
    });
  }
}
