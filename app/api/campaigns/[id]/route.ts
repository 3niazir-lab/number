import { NextRequest, NextResponse } from 'next/server';
import { requireAdminRequest } from '@/lib/server/auth';
import { getRuntimeEnvVar } from '@/lib/server/cf-env';
import {
  deleteCampaign,
  getDb,
  getSystemSettings,
  listCampaigns,
  updateCampaignStatus,
} from '@/lib/server/db';
import type { CampaignStatus } from '@/lib/domain/types';

export const runtime = 'nodejs';

const ALLOWED_STATUSES: CampaignStatus[] = [
  'draft',
  'collecting',
  'paused',
  'completed',
  'cancelled',
];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  const { id } = await context.params;
  let body: { status?: CampaignStatus } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
  }

  if (!body.status || !ALLOWED_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: 'وضعیت کمپین معتبر نیست.' }, { status: 400 });
  }

  const db = await getDb();
  const updated = await updateCampaignStatus(db, id, body.status);
  if (!updated) {
    return NextResponse.json({ error: 'کمپین یافت نشد.' }, { status: 404 });
  }

  let notificationSent = false;
  if (body.status === 'completed') {
    const settings = await getSystemSettings(db);
    const botToken = await getRuntimeEnvVar('TELEGRAM_BOT_TOKEN');
    if (settings.notify_on_complete && botToken && settings.admin_chat_id) {
      const target = (await listCampaigns(db)).find((c) => c.id === id);
      try {
        const tgRes = await fetch(
          `https://api.telegram.org/bot${botToken}/sendMessage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: settings.admin_chat_id,
              text: `کمپین "${target?.name ?? id}" تکمیل شد.\nتایید شده در تلگرام: ${target?.confirmed_count ?? 0}`,
            }),
          }
        );
        notificationSent = tgRes.ok;
      } catch {
        notificationSent = false;
      }
    }
  }

  return NextResponse.json({ ok: true, notificationSent });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdminRequest(req))) {
    return NextResponse.json({ error: 'احراز هویت الزامی است.' }, { status: 401 });
  }

  const { id } = await context.params;
  const db = await getDb();
  const deleted = await deleteCampaign(db, id);
  if (!deleted) {
    return NextResponse.json({ error: 'کمپین یافت نشد.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
