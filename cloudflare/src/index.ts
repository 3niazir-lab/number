import {
  extractStartCampaignCode,
  type TelegramUpdatePayload,
  validateOwnContactUpdate,
  verifyWebhookSecretHeader,
} from '../../lib/domain/telegram';
import {
  formatCampaignReportCsv,
  formatCsvExport,
  formatTxtExport,
} from '../../lib/domain/exports';
import { maskPhoneE164 } from '../../lib/domain/phone';
import { parseBearerToken } from '../../lib/domain/auth';
import type { QueueJobPayload, WorkerEnv } from './types';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isAuthorized(req: Request, env: WorkerEnv): boolean {
  const expected = env.ADMIN_PASSCODE?.trim();
  if (!expected) return false;
  const token = parseBearerToken(req.headers.get('authorization'));
  if (!token) return false;
  return verifyWebhookSecretHeader(token, expected);
}

const worker = {
  async fetch(req: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    // 1. Telegram Bot API Webhook
    if (req.method === 'POST' && path.startsWith('/webhook/telegram/')) {
      const providedPathSecret = path.replace('/webhook/telegram/', '');
      const expectedPathSecret = env.WEBHOOK_SECRET_PATH?.trim() ?? '';
      if (!expectedPathSecret || !verifyWebhookSecretHeader(providedPathSecret, expectedPathSecret)) {
        return json({ error: 'Unauthorized' }, 403);
      }

      const expectedHeaderSecret = env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? '';
      if (expectedHeaderSecret) {
        const headerToken = req.headers.get('x-telegram-bot-api-secret-token');
        if (!verifyWebhookSecretHeader(headerToken, expectedHeaderSecret)) {
          return json({ error: 'Forbidden' }, 403);
        }
      }

      const update = (await req.json()) as TelegramUpdatePayload;

      if (update.message?.text?.startsWith('/start') && update.message.chat?.id) {
        const code = extractStartCampaignCode(update.message.text);
        if (env.TELEGRAM_BOT_TOKEN) {
          await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: update.message.chat.id,
              text:
                'برای تایید شماره تلفن خود در سامانه، فقط شماره تلفن شما ثبت می‌شود. ' +
                'با فشردن دکمه زیر شماره خود را به اشتراک بگذارید.' +
                (code ? `\nکد کمپین: ${code}` : ''),
              reply_markup: {
                keyboard: [[{ text: 'اشتراک‌گذاری شماره من', request_contact: true }]],
                resize_keyboard: true,
                one_time_keyboard: true,
              },
            }),
          });
        }
        return json({ ok: true });
      }

      const validation = validateOwnContactUpdate(update);
      if (!validation.ok) {
        return json({ ok: false, reason: validation.reason });
      }

      await env.OPTIN_QUEUE.send({
        kind: 'optin_record',
        updateId: validation.updateId,
        phoneE164: validation.phoneE164,
        campaignCode: validation.campaignCode,
        consentAt: new Date().toISOString(),
      });

      return json({ ok: true, queued: true });
    }

    // 2. Protected Admin API Routes
    if (!isAuthorized(req, env)) {
      return json({ error: 'احراز هویت الزامی است.' }, 401);
    }

    if (req.method === 'GET' && path === '/api/campaigns') {
      const { results } = await env.DB.prepare(
        `SELECT c.id, c.code, c.name, c.status, c.created_at, c.completed_at,
          SUM(CASE WHEN v.status = 'telegram_confirmed' THEN 1 ELSE 0 END) AS confirmed_count,
          SUM(CASE WHEN v.status = 'not_verified' THEN 1 ELSE 0 END) AS not_verified_count
         FROM campaigns c
         LEFT JOIN verified_numbers v ON v.campaign_id = c.id
         GROUP BY c.id ORDER BY c.created_at DESC`
      ).all();
      return json({ campaigns: results });
    }

    if (req.method === 'GET' && path === '/api/numbers') {
      const status = url.searchParams.get('status') ?? 'all';
      const search = url.searchParams.get('search') ?? '';
      let query = 'SELECT id, phone_e164, campaign_id, status, consent_at, source, created_at FROM verified_numbers WHERE 1=1';
      const params: unknown[] = [];
      if (status === 'telegram_confirmed' || status === 'not_verified') {
        query += ' AND status = ?';
        params.push(status);
      }
      if (search.trim()) {
        query += ' AND phone_e164 LIKE ?';
        params.push(`%${search.trim()}%`);
      }
      query += ' ORDER BY created_at DESC LIMIT 100';

      const { results } = await env.DB.prepare(query).bind(...params).all<{
        id: string;
        phone_e164: string;
        campaign_id: string;
        status: string;
        consent_at: string | null;
        source: string;
        created_at: string;
      }>();

      return json({
        items: results.map((r) => ({
          ...r,
          phone_e164: undefined,
          phone_masked: maskPhoneE164(r.phone_e164),
        })),
      });
    }

    if (req.method === 'POST' && path === '/api/exports') {
      const body = (await req.json()) as {
        format?: 'csv' | 'txt' | 'csv_report';
        campaignId?: string | null;
      };
      const format = body.format ?? 'csv';
      const exportId = crypto.randomUUID();
      const downloadToken = crypto.randomUUID().replace(/-/g, '');
      const r2Key = `exports/${exportId}.${format === 'txt' ? 'txt' : 'csv'}`;
      const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();

      await env.DB.prepare(
        `INSERT INTO export_jobs (id, campaign_id, format, status, record_count, r2_object_key, download_token, expires_at, created_at)
         VALUES (?, ?, ?, 'queued', 0, ?, ?, ?, ?)`
      )
        .bind(exportId, body.campaignId ?? null, format, r2Key, downloadToken, expiresAt, new Date().toISOString())
        .run();

      await env.OPTIN_QUEUE.send({
        kind: 'generate_export',
        exportId,
        campaignId: body.campaignId ?? null,
        format,
        r2Key,
      });

      return json({ exportId, downloadToken, status: 'queued' }, 202);
    }

    if (req.method === 'GET' && path.startsWith('/api/exports/') && path.endsWith('/download')) {
      const exportId = path.split('/')[3];
      const token = url.searchParams.get('token') ?? '';
      const job = await env.DB.prepare('SELECT * FROM export_jobs WHERE id = ?')
        .bind(exportId)
        .first<{ r2_object_key: string; download_token: string; expires_at: string; format: string }>();

      if (!job || !verifyWebhookSecretHeader(token, job.download_token)) {
        return json({ error: 'Forbidden' }, 403);
      }
      if (new Date(job.expires_at).getTime() < Date.now()) {
        return json({ error: 'Expired' }, 410);
      }
      const obj = await env.EXPORTS_BUCKET.get(job.r2_object_key);
      if (!obj) {
        return json({ error: 'Not ready' }, 404);
      }
      return new Response(obj.body, {
        headers: {
          'Content-Type': job.format === 'txt' ? 'text/plain; charset=utf-8' : 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="export-${exportId}.${job.format === 'txt' ? 'txt' : 'csv'}"`,
        },
      });
    }

    return json({ error: 'Not Found' }, 404);
  },

  async queue(batch: { messages: Array<{ body: QueueJobPayload; ack(): void }> }, env: WorkerEnv): Promise<void> {
    for (const msg of batch.messages) {
      const job = msg.body;

      if (job.kind === 'optin_record') {
        const dup = await env.DB.prepare('SELECT update_id FROM webhook_updates WHERE update_id = ?')
          .bind(job.updateId)
          .first();

        if (!dup) {
          const campaign = job.campaignCode
            ? await env.DB.prepare('SELECT id FROM campaigns WHERE code = ?').bind(job.campaignCode).first<{ id: string }>()
            : await env.DB.prepare("SELECT id FROM campaigns WHERE status = 'collecting' ORDER BY created_at DESC LIMIT 1").first<{ id: string }>();

          if (campaign) {
            await env.DB.prepare(
              'INSERT INTO webhook_updates (update_id, processed_at) VALUES (?, ?) ON CONFLICT(update_id) DO NOTHING'
            )
              .bind(job.updateId, new Date().toISOString())
              .run();

            await env.DB.prepare(
              `INSERT INTO verified_numbers (id, phone_e164, campaign_id, status, consent_at, source, created_at)
               VALUES (?, ?, ?, 'telegram_confirmed', ?, 'telegram_contact_share', ?)
               ON CONFLICT(phone_e164) DO UPDATE SET
                 status = 'telegram_confirmed',
                 consent_at = excluded.consent_at,
                 source = 'telegram_contact_share',
                 campaign_id = excluded.campaign_id`
            )
              .bind(crypto.randomUUID(), job.phoneE164, campaign.id, job.consentAt, job.consentAt)
              .run();
          }
        }
        msg.ack();
        continue;
      }

      if (job.kind === 'generate_export') {
        let content = '';
        let count = 0;

        if (job.format === 'csv_report') {
          const { results } = await env.DB.prepare(
            `SELECT c.name, c.code, c.status, c.created_at,
              SUM(CASE WHEN v.status = 'telegram_confirmed' THEN 1 ELSE 0 END) AS confirmed_count,
              SUM(CASE WHEN v.status = 'not_verified' THEN 1 ELSE 0 END) AS not_verified_count,
              COUNT(v.id) AS total_count
             FROM campaigns c LEFT JOIN verified_numbers v ON v.campaign_id = c.id GROUP BY c.id`
          ).all<{
            name: string;
            code: string;
            status: string;
            created_at: string;
            confirmed_count: number;
            not_verified_count: number;
            total_count: number;
          }>();
          content = formatCampaignReportCsv(results);
          count = results.length;
        } else {
          const query = job.campaignId
            ? "SELECT phone_e164, status FROM verified_numbers WHERE status = 'telegram_confirmed' AND campaign_id = ?"
            : "SELECT phone_e164, status FROM verified_numbers WHERE status = 'telegram_confirmed'";
          const stmt = job.campaignId
            ? env.DB.prepare(query).bind(job.campaignId)
            : env.DB.prepare(query);
          const { results } = await stmt.all<{
            phone_e164: string;
            status: 'telegram_confirmed';
          }>();

          content = job.format === 'txt' ? formatTxtExport(results) : formatCsvExport(results);
          count = results.length;
        }

        await env.EXPORTS_BUCKET.put(job.r2Key, content, {
          httpMetadata: {
            contentType: job.format === 'txt' ? 'text/plain; charset=utf-8' : 'text/csv; charset=utf-8',
          },
        });

        await env.DB.prepare(
          "UPDATE export_jobs SET status = 'ready', record_count = ? WHERE id = ?"
        )
          .bind(count, job.exportId)
          .run();

        msg.ack();
      }
    }
  },

  async scheduled(_event: unknown, env: WorkerEnv): Promise<void> {
    const nowIso = new Date().toISOString();
    const { results: expired } = await env.DB.prepare(
      'SELECT id, r2_object_key FROM export_jobs WHERE expires_at < ?'
    )
      .bind(nowIso)
      .all<{ id: string; r2_object_key: string | null }>();

    for (const item of expired) {
      if (item.r2_object_key) {
        await env.EXPORTS_BUCKET.delete(item.r2_object_key);
      }
      await env.DB.prepare('DELETE FROM export_jobs WHERE id = ?').bind(item.id).run();
    }
  },
};

export default worker;
