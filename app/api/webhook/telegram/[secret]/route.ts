import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqualString } from '@/lib/auth';
import { getSetting, recordTelegramConsentShare } from '@/lib/db';
import {
  buildRequestContactReplyMarkup,
  redactPhoneForLog,
  validateTelegramWebhookUpdate,
  type TelegramUpdatePayload,
} from '@/lib/telegram';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ secret: string }> }
) {
  const { secret } = await context.params;
  const expectedSecret = (
    getSetting('telegram_webhook_secret') ||
    process.env.TELEGRAM_WEBHOOK_SECRET ||
    ''
  ).trim();

  if (!expectedSecret) {
    return NextResponse.json({ error: 'Webhook secret not configured.' }, { status: 503 });
  }

  const headerSecret = req.headers.get('x-telegram-bot-api-secret-token') || '';
  const pathMatches = timingSafeEqualString(secret, expectedSecret);
  const headerMatches = headerSecret ? timingSafeEqualString(headerSecret, expectedSecret) : false;

  if (!pathMatches && !headerMatches) {
    return NextResponse.json({ error: 'Unauthorized webhook request.' }, { status: 401 });
  }

  let update: TelegramUpdatePayload;
  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const validation = validateTelegramWebhookUpdate(update);
  const botToken = (getSetting('telegram_bot_token') || process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = update.message?.chat?.id;

  if (validation.reason === 'start_command' && botToken && chatId) {
    const notice = [
      'برای ثبت و تأیید اختیاری شماره تلفن خود در این کمپین، دکمه زیر را لمس کنید.',
      'اطلاعات ذخیره‌شده: فقط شماره تلفن نرمال‌سازی‌شده، کد کمپین و زمان رضایت.',
      'شناسه، نام کاربری و عکس پروفایل تلگرام شما ذخیره نمی‌شود و هر زمان می‌توانید درخواست حذف دهید.',
    ].join('\n\n');

    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: notice,
        reply_markup: buildRequestContactReplyMarkup(),
      }),
    }).catch(() => undefined);

    return NextResponse.json({ ok: true, action: 'prompted_contact_share' });
  }

  if (!validation.valid || !validation.phoneE164 || !validation.updateId) {
    console.info(
      JSON.stringify({
        event: 'webhook_ignored',
        reason: validation.reason,
        updateId: update?.update_id ?? null,
      })
    );
    return NextResponse.json({ ok: true, accepted: false, reason: validation.reason });
  }

  const result = recordTelegramConsentShare({
    updateId: validation.updateId,
    phoneE164: validation.phoneE164,
    campaignCode: validation.campaignCode || null,
  });

  console.info(
    JSON.stringify({
      event: 'webhook_consent_recorded',
      updateId: validation.updateId,
      maskedPhone: redactPhoneForLog(validation.phoneE164),
      duplicateUpdate: result.duplicateUpdate,
      status: result.status,
    })
  );

  if (botToken && chatId && !result.duplicateUpdate) {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: 'شماره شما با رضایت خودتان با موفقیت ثبت و تأیید شد. متشکریم.',
        reply_markup: { remove_keyboard: true },
      }),
    }).catch(() => undefined);
  }

  return NextResponse.json({
    ok: true,
    accepted: true,
    duplicateUpdate: result.duplicateUpdate,
    status: result.status,
  });
}
