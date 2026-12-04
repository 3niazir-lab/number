import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/api-auth';
import {
  updateCampaignStatus,
  deleteCampaignAndRecords,
  getSetting,
  type CampaignStatus,
} from '@/lib/db';

const ALLOWED_STATUSES: CampaignStatus[] = ['draft', 'collecting', 'completed', 'cancelled'];

async function notifyAdminCampaignCompleted(campaignName: string, confirmedCount: number) {
  const botToken = (getSetting('telegram_bot_token') || process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const adminChatId = (getSetting('admin_chat_id') || process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
  if (!botToken || !adminChatId) return { notified: false, reason: 'not_configured' };

  try {
    const text = `کمپین «${campaignName}» به پایان رسید.\nتعداد شماره‌های تأییدشده با رضایت: ${confirmedCount}`;
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: adminChatId,
        text,
      }),
    });
    return { notified: res.ok };
  } catch {
    return { notified: false, reason: 'network_error' };
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  let body: { status?: CampaignStatus };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بدنه درخواست نامعتبر است.' }, { status: 400 });
  }

  if (!body.status || !ALLOWED_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: 'وضعیت کمپین نامعتبر است.' }, { status: 400 });
  }

  const updated = updateCampaignStatus(id, body.status);
  if (!updated) {
    return NextResponse.json({ error: 'کمپین یافت نشد.' }, { status: 404 });
  }

  let notificationResult = null;
  if (body.status === 'completed') {
    notificationResult = await notifyAdminCampaignCompleted(updated.name, updated.confirmed_count);
  }

  return NextResponse.json({ campaign: updated, notificationResult });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAdminAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const deleted = deleteCampaignAndRecords(id);
  if (!deleted) {
    return NextResponse.json({ error: 'کمپین یافت نشد.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
