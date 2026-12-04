import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { getDb, recordTelegramOptIn } from '@/lib/server/db';
import { jsonErrorResponse } from '@/lib/server/logger';
import { validateOwnContactUpdate } from '@/lib/domain/telegram';

export const runtime = 'nodejs';

/**
 * Admin-only endpoint to verify the consent-based Telegram request_contact pipeline locally
 * without requiring a live public Telegram Bot webhook.
 */
export async function POST(req: NextRequest) {
  try {
    if (!(await requireAdminRequest(req))) {
      return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
    }

    let body: {
      phoneNumber?: string;
      senderUserId?: number;
      contactUserId?: number;
      campaignCode?: string;
    } = {};

    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }

    const updateId = Math.floor(Date.now() % 2_000_000_000);
    const senderId = Number(body.senderUserId ?? 88442211);
    const contactId = Number(body.contactUserId ?? senderId);

    const validation = validateOwnContactUpdate(
      {
        update_id: updateId,
        message: {
          message_id: 1,
          from: { id: senderId, is_bot: false },
          contact: {
            phone_number: String(body.phoneNumber ?? ''),
            user_id: contactId,
          },
        },
      },
      body.campaignCode ?? null
    );

    if (!validation.ok) {
      const reasonFa =
        validation.reason === 'not_own_contact'
          ? 'رد شد: مخاطب ارسال‌شده متعلق به کاربر دیگری است (user_id با فرستنده یکسان نیست).'
          : validation.reason === 'invalid_phone_number'
          ? 'رد شد: فرمت شماره تلفن معتبر نیست.'
          : 'رد شد: ساختار پیام تماس تلگرام معتبر نیست.';
      return NextResponse.json(
        { ok: false, reason: validation.reason, error: reasonFa },
        { status: 400 }
      );
    }

    const db = await getDb();
    const res = await recordTelegramOptIn(db, {
      updateId: validation.updateId,
      phoneE164: validation.phoneE164,
      campaignCode: validation.campaignCode,
    });

    if (res.status === 'no_active_campaign') {
      return NextResponse.json(
        { error: 'هیچ کمپین فعالی برای ثبت تایید وجود ندارد.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      status: res.status,
      campaignId: res.campaignId,
    });
  } catch (err) {
    return jsonErrorResponse({
      source: 'webhook',
      route: 'POST /api/webhook/simulate',
      userMessage: 'خطا در شبیه‌سازی وب‌هوک.',
      error: err,
    });
  }
}
