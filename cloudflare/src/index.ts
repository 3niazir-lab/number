/// <reference path="./cloudflare-types.d.ts" />
import {
  buildCampaignReportCsv,
  buildCsvExport,
  buildTxtExport,
  buildXlsxExport,
  parseSpreadsheetImport,
} from '../../lib/export-formats';
import {
  buildRequestContactReplyMarkup,
  redactPhoneForLog,
  validateTelegramWebhookUpdate,
  type TelegramUpdatePayload,
} from '../../lib/telegram';
import { generatePhoneRange } from '../../lib/phone';
import {
  extractBearerToken,
  hashPasswordPbkdf2,
  signWorkerToken,
  timingSafeEqualString,
  verifyPasswordPbkdf2,
  verifyWorkerToken,
} from './worker-auth';
import {
  auditPhoneRecords,
  createCampaign,
  createExportJobRecord,
  deleteCampaignAndRecords,
  deletePhoneRecord,
  ensureD1Seeded,
  estimateExportDuration,
  getAppSettingsView,
  getConfirmedPhonesForExport,
  getExportJob,
  getOrCreateSigningSecret,
  getOverviewMetrics,
  getSetting,
  insertPendingNumbersBatch,
  listCampaigns,
  listExportJobs,
  queryPhoneRecords,
  recordTelegramConsentShare,
  runRetentionCleanup,
  setSetting,
  updateCampaignStatus,
  type CampaignStatus,
  type ExportFormat,
  type PhoneRecordSource,
  type PhoneVerificationStatus,
} from './d1-store';

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  BOT_USERNAME?: string;
  ADMIN_PASSCODE?: string;
  SESSION_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_ADMIN_CHAT_ID?: string;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_STATUSES: CampaignStatus[] = ['draft', 'collecting', 'completed', 'cancelled'];
const ALLOWED_EXPORT_FORMATS: ExportFormat[] = ['xlsx', 'csv', 'txt', 'report_csv'];

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function resolveSetting(
  db: D1Database,
  dbKey: string,
  envValue: string | undefined
): Promise<string> {
  const fromDb = await getSetting(db, dbKey);
  if (fromDb && fromDb.trim().length > 0) return fromDb.trim();
  if (envValue && envValue.trim().length > 0) return envValue.trim();
  return '';
}

async function requireAdminAuth(
  request: Request,
  env: Env,
  signingSecret: string
): Promise<{ ok: true } | { ok: false; response: Response }> {
  const token = extractBearerToken(request.headers.get('Authorization'));
  if (!token) {
    return {
      ok: false,
      response: jsonResponse({ error: 'احراز هویت الزامی است.' }, 401),
    };
  }
  const verified = await verifyWorkerToken(token, 'admin', signingSecret);
  if (!verified) {
    return {
      ok: false,
      response: jsonResponse({ error: 'نشست کاربری نامعتبر یا منقضی شده است.' }, 401),
    };
  }
  return { ok: true };
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Serve static Next.js frontend assets for all non-API routes
    if (!path.startsWith('/api/')) {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return jsonResponse({ ok: true, service: 'telegram-optin-d1-worker' });
    }

    if (!env.DB) {
      return jsonResponse(
        { error: 'دیتابیس کلودفلر D1 (با نام اتصال DB) به این Worker متصل نشده است.' },
        503
      );
    }

    try {
      await ensureD1Seeded(env.DB);
      const signingSecret = await getOrCreateSigningSecret(env.DB, env.SESSION_SECRET);

    // 1. Official Telegram Bot API Webhook
    if (path.startsWith('/api/webhook/telegram/') && request.method === 'POST') {
      const secretFromPath = decodeURIComponent(path.slice('/api/webhook/telegram/'.length));
      const headerSecret = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
      const expected = await resolveSetting(
        env.DB,
        'telegram_webhook_secret',
        env.TELEGRAM_WEBHOOK_SECRET
      );

      if (!expected) {
        return jsonResponse({ error: 'Webhook secret not configured.' }, 503);
      }

      const pathMatches = timingSafeEqualString(secretFromPath, expected);
      const headerMatches = headerSecret ? timingSafeEqualString(headerSecret, expected) : false;

      if (!pathMatches && !headerMatches) {
        return jsonResponse({ error: 'Unauthorized webhook request.' }, 401);
      }

      const update = (await request.json().catch(() => null)) as TelegramUpdatePayload | null;
      if (!update) return jsonResponse({ error: 'Invalid JSON' }, 400);

      const validation = validateTelegramWebhookUpdate(update);
      const botToken = await resolveSetting(env.DB, 'telegram_bot_token', env.TELEGRAM_BOT_TOKEN);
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

        return jsonResponse({ ok: true, action: 'prompted_contact_share' });
      }

      if (!validation.valid || !validation.phoneE164 || !validation.updateId) {
        return jsonResponse({ ok: true, accepted: false, reason: validation.reason });
      }

      const result = await recordTelegramConsentShare(env.DB, {
        updateId: validation.updateId,
        phoneE164: validation.phoneE164,
        campaignCode: validation.campaignCode || null,
      });

      console.log(
        JSON.stringify({
          event: 'd1_consent_recorded',
          maskedPhone: redactPhoneForLog(validation.phoneE164),
          updateId: validation.updateId,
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

      return jsonResponse({
        ok: true,
        accepted: true,
        duplicateUpdate: result.duplicateUpdate,
        status: result.status,
      });
    }

    // 2. Authentication (First-Run Claim + Login)
    if (path === '/api/auth') {
      const envPasscode = (env.ADMIN_PASSCODE || '').trim();
      const claimedHash = await getSetting(env.DB, 'admin_password_hash');

      if (request.method === 'GET') {
        const token = extractBearerToken(request.headers.get('Authorization'));
        const authenticated = Boolean(
          token && (await verifyWorkerToken(token, 'admin', signingSecret))
        );
        return jsonResponse({
          envPasscodeActive: Boolean(envPasscode),
          adminClaimed: Boolean(claimedHash),
          needsClaim: !envPasscode && !claimedHash,
          authenticated,
        });
      }

      if (request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as {
          action?: string;
          password?: string;
        } | null;
        if (!body) {
          return jsonResponse({ error: 'بدنه درخواست نامعتبر است.' }, 400);
        }

        const password = typeof body.password === 'string' ? body.password.trim() : '';
        if (!password || password.length < 6) {
          return jsonResponse({ error: 'رمز عبور باید حداقل ۶ کاراکتر باشد.' }, 400);
        }

        if (body.action === 'claim') {
          if (envPasscode || claimedHash) {
            return jsonResponse(
              { error: 'رمز عبور مدیر قبلاً تنظیم شده است. لطفاً وارد شوید.' },
              409
            );
          }
          const hash = await hashPasswordPbkdf2(password);
          await setSetting(env.DB, 'admin_password_hash', hash);

          const token = await signWorkerToken(
            { sub: 'admin', scope: 'admin', exp: Date.now() + 12 * 3600_000 },
            signingSecret
          );
          return jsonResponse({ token, claimed: true });
        }

        if (body.action === 'login') {
          let valid = false;
          if (envPasscode) {
            valid = timingSafeEqualString(password, envPasscode);
          } else if (claimedHash) {
            valid = await verifyPasswordPbkdf2(password, claimedHash);
          } else {
            return jsonResponse(
              { error: 'ابتدا باید رمز عبور مدیر را برای اولین بار تعریف کنید.' },
              400
            );
          }

          if (!valid) {
            return jsonResponse({ error: 'رمز عبور نادرست است.' }, 401);
          }

          const token = await signWorkerToken(
            { sub: 'admin', scope: 'admin', exp: Date.now() + 12 * 3600_000 },
            signingSecret
          );
          return jsonResponse({ token });
        }

        return jsonResponse({ error: 'عملیات نامعتبر است.' }, 400);
      }
    }

    // 3. Signed Export Download (accepts ?token=... query param or Bearer header)
    if (path.startsWith('/api/exports/') && path.endsWith('/download') && request.method === 'GET') {
      const id = path.split('/')[3];
      const queryToken = url.searchParams.get('token');
      const bearerToken = extractBearerToken(request.headers.get('Authorization'));

      let authorized = false;
      if (queryToken) {
        const parsed = await verifyWorkerToken(queryToken, 'export_download', signingSecret);
        if (parsed && parsed.resourceId === id) {
          authorized = true;
        }
      } else if (bearerToken) {
        const parsed = await verifyWorkerToken(bearerToken, 'admin', signingSecret);
        if (parsed) authorized = true;
      }

      if (!authorized) {
        return jsonResponse({ error: 'لینک دانلود نامعتبر یا منقضی شده است.' }, 401);
      }

      const job = await getExportJob(env.DB, id);
      if (!job) return jsonResponse({ error: 'فایل خروجی یافت نشد.' }, 404);
      if (job.status === 'expired') {
        return jsonResponse({ error: 'مهلت دانلود این فایل به پایان رسیده است.' }, 410);
      }

      const dateStamp = new Date().toISOString().slice(0, 10);

      if (job.format === 'report_csv') {
        const campaigns = await listCampaigns(env.DB);
        const filtered = job.campaign_id
          ? campaigns.filter((c) => c.id === job.campaign_id)
          : campaigns;
        const csv = buildCampaignReportCsv(
          filtered.map((c) => ({
            campaignName: c.name,
            campaignCode: c.code,
            status: c.status,
            confirmedCount: c.confirmed_count,
            notVerifiedCount: c.not_verified_count,
            createdAt: c.created_at,
          }))
        );
        return new Response(csv, {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="campaign-report-${dateStamp}.csv"`,
            'Cache-Control': 'no-store',
          },
        });
      }

      const confirmedPhones = await getConfirmedPhonesForExport(env.DB, job.campaign_id);

      if (job.format === 'txt') {
        return new Response(buildTxtExport(confirmedPhones), {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Content-Disposition': `attachment; filename="verified-numbers-${dateStamp}.txt"`,
            'Cache-Control': 'no-store',
          },
        });
      }

      if (job.format === 'csv') {
        return new Response(buildCsvExport(confirmedPhones), {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="verified-numbers-${dateStamp}.csv"`,
            'Cache-Control': 'no-store',
          },
        });
      }

      const xlsxBytes = buildXlsxExport(confirmedPhones);
      const bufferCopy = new Uint8Array(xlsxBytes.byteLength);
      bufferCopy.set(xlsxBytes);
      return new Response(bufferCopy.buffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="verified-numbers-${dateStamp}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    // 4. All Remaining Admin API Endpoints require Bearer Admin Token
    const auth = await requireAdminAuth(request, env, signingSecret);
    if (!auth.ok) return auth.response;

    const origin = url.origin;

    // GET /api/overview
    if (path === '/api/overview' && request.method === 'GET') {
      const [metrics, campaigns, settings] = await Promise.all([
        getOverviewMetrics(env.DB),
        listCampaigns(env.DB),
        getAppSettingsView(env.DB, origin, env),
      ]);
      return jsonResponse({ metrics, campaigns, settings });
    }

    // GET & POST /api/campaigns
    if (path === '/api/campaigns') {
      if (request.method === 'GET') {
        return jsonResponse({ campaigns: await listCampaigns(env.DB) });
      }
      if (request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as {
          name?: string;
          code?: string;
        } | null;
        if (!body) return jsonResponse({ error: 'ساختار درخواست نامعتبر است.' }, 400);

        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (name.length < 3 || name.length > 120) {
          return jsonResponse({ error: 'نام کمپین باید بین ۳ تا ۱۲۰ کاراکتر باشد.' }, 400);
        }

        try {
          const campaign = await createCampaign(env.DB, name, body.code);
          return jsonResponse({ campaign }, 201);
        } catch (err) {
          const msg =
            err instanceof Error && err.message.includes('UNIQUE')
              ? 'کد کمپین تکراری است. لطفاً کد دیگری انتخاب کنید.'
              : 'خطا در ایجاد کمپین.';
          return jsonResponse({ error: msg }, 409);
        }
      }
    }

    // PATCH & DELETE /api/campaigns/:id
    if (path.startsWith('/api/campaigns/')) {
      const id = path.slice('/api/campaigns/'.length);
      if (request.method === 'PATCH') {
        const body = (await request.json().catch(() => null)) as {
          status?: CampaignStatus;
        } | null;
        if (!body) return jsonResponse({ error: 'بدنه درخواست نامعتبر است.' }, 400);
        if (!body.status || !ALLOWED_STATUSES.includes(body.status)) {
          return jsonResponse({ error: 'وضعیت کمپین نامعتبر است.' }, 400);
        }

        const updated = await updateCampaignStatus(env.DB, id, body.status);
        if (!updated) return jsonResponse({ error: 'کمپین یافت نشد.' }, 404);

        let notificationResult: { notified: boolean; reason?: string } | null = null;
        if (body.status === 'completed') {
          const botToken = await resolveSetting(env.DB, 'telegram_bot_token', env.TELEGRAM_BOT_TOKEN);
          const adminChatId = await resolveSetting(
            env.DB,
            'admin_chat_id',
            env.TELEGRAM_ADMIN_CHAT_ID
          );
          if (botToken && adminChatId) {
            try {
              const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: adminChatId,
                  text: `کمپین «${updated.name}» به پایان رسید.\nتعداد شماره‌های تأییدشده با رضایت: ${updated.confirmed_count}`,
                }),
              });
              notificationResult = { notified: res.ok };
            } catch {
              notificationResult = { notified: false, reason: 'network_error' };
            }
          } else {
            notificationResult = { notified: false, reason: 'not_configured' };
          }
        }

        return jsonResponse({ campaign: updated, notificationResult });
      }

      if (request.method === 'DELETE') {
        const deleted = await deleteCampaignAndRecords(env.DB, id);
        if (!deleted) return jsonResponse({ error: 'کمپین یافت نشد.' }, 404);
        return jsonResponse({ deleted: true });
      }
    }

    // GET /api/numbers
    if (path === '/api/numbers' && request.method === 'GET') {
      const sp = url.searchParams;
      const result = await queryPhoneRecords(env.DB, {
        search: sp.get('search') || '',
        status: (sp.get('status') || 'all') as 'all' | PhoneVerificationStatus,
        campaignId: sp.get('campaignId') || 'all',
        source: (sp.get('source') || 'all') as 'all' | PhoneRecordSource,
        revealFull: sp.get('reveal') === '1',
        limit: Number.parseInt(sp.get('limit') || '100', 10) || 100,
        offset: Number.parseInt(sp.get('offset') || '0', 10) || 0,
      });
      return jsonResponse(result);
    }

    // POST /api/numbers/range
    if (path === '/api/numbers/range' && request.method === 'POST') {
      const body = (await request.json().catch(() => null)) as {
        campaignId?: string;
        prefix?: string;
        startNumber?: string;
        endNumber?: string;
        previewOnly?: boolean;
      } | null;
      if (!body) return jsonResponse({ error: 'بدنه درخواست نامعتبر است.' }, 400);

      const rangeResult = generatePhoneRange({
        prefix: body.prefix || '',
        startNumber: body.startNumber || '',
        endNumber: body.endNumber || '',
        maxLimit: 10000,
      });

      if (!rangeResult.ok) {
        return jsonResponse({ error: rangeResult.error }, 400);
      }

      if (body.previewOnly) {
        return jsonResponse({
          previewOnly: true,
          totalCount: rangeResult.totalCount,
          sample: rangeResult.numbers.slice(0, 10),
        });
      }

      const campaignId = (body.campaignId || '').trim();
      const campaigns = await listCampaigns(env.DB);
      if (!campaigns.some((c) => c.id === campaignId)) {
        return jsonResponse({ error: 'کمپین انتخاب‌شده معتبر نیست.' }, 400);
      }

      const summary = await insertPendingNumbersBatch(
        env.DB,
        campaignId,
        rangeResult.numbers,
        'range_builder'
      );

      return jsonResponse({
        ok: true,
        statusAssigned: 'not_verified',
        ...summary,
      });
    }

    // POST /api/numbers/import
    if (path === '/api/numbers/import' && request.method === 'POST') {
      let formData: FormData;
      try {
        formData = await request.formData();
      } catch {
        return jsonResponse({ error: 'ارسال فایل به صورت FormData الزامی است.' }, 400);
      }

      const file = formData.get('file');
      const campaignId = String(formData.get('campaignId') || '').trim();
      const previewOnly = String(formData.get('previewOnly') || '') === '1';

      if (!file || typeof file === 'string') {
        return jsonResponse({ error: 'لطفاً یک فایل اکسل (XLSX) یا CSV انتخاب کنید.' }, 400);
      }

      const uploadedFile = file as File;
      if (uploadedFile.size === 0) {
        return jsonResponse({ error: 'فایل انتخاب‌شده خالی است.' }, 400);
      }
      if (uploadedFile.size > MAX_UPLOAD_BYTES) {
        return jsonResponse({ error: 'حداکثر حجم فایل ۱۰ مگابایت است.' }, 400);
      }

      let parsed;
      try {
        const arrayBuffer = await uploadedFile.arrayBuffer();
        parsed = parseSpreadsheetImport(new Uint8Array(arrayBuffer), uploadedFile.name);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'خطا در خواندن فایل اکسل.';
        return jsonResponse({ error: message }, 400);
      }

      if (parsed.validNumbers.length === 0) {
        return jsonResponse({ error: 'هیچ شماره تلفن معتبری در فایل یافت نشد.' }, 400);
      }

      if (previewOnly) {
        return jsonResponse({
          previewOnly: true,
          validCount: parsed.validNumbers.length,
          duplicateInFile: parsed.duplicateInFile,
          invalidRows: parsed.invalidRows,
          totalRowsScanned: parsed.totalRowsScanned,
          sample: parsed.validNumbers.slice(0, 10),
        });
      }

      const campaigns = await listCampaigns(env.DB);
      if (!campaigns.some((c) => c.id === campaignId)) {
        return jsonResponse({ error: 'کمپین انتخاب‌شده معتبر نیست.' }, 400);
      }

      const summary = await insertPendingNumbersBatch(
        env.DB,
        campaignId,
        parsed.validNumbers,
        'excel_import'
      );

      return jsonResponse({
        ok: true,
        statusAssigned: 'not_verified',
        duplicateInFile: parsed.duplicateInFile,
        invalidRows: parsed.invalidRows,
        totalRowsScanned: parsed.totalRowsScanned,
        ...summary,
      });
    }

    // POST /api/numbers/check
    if (path === '/api/numbers/check' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { campaignId?: string };
      const campaignFilter =
        body.campaignId && body.campaignId !== 'all' ? body.campaignId : null;
      const audit = await auditPhoneRecords(env.DB, campaignFilter);
      return jsonResponse({
        ok: true,
        ...audit,
        checkedAt: new Date().toISOString(),
      });
    }

    // DELETE /api/numbers/:id
    if (path.startsWith('/api/numbers/') && request.method === 'DELETE') {
      const id = path.slice('/api/numbers/'.length);
      const deleted = await deletePhoneRecord(env.DB, id);
      if (!deleted) return jsonResponse({ error: 'رکورد شماره یافت نشد.' }, 404);
      return jsonResponse({ deleted: true });
    }

    // GET & POST /api/exports (D1-only, no R2 or Queues required)
    if (path === '/api/exports') {
      if (request.method === 'GET') {
        const jobs = await listExportJobs(env.DB);
        const confirmedPhones = await getConfirmedPhonesForExport(env.DB, null);
        return jsonResponse({
          jobs,
          confirmedCount: confirmedPhones.length,
          estimate: estimateExportDuration(confirmedPhones.length),
        });
      }

      if (request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as {
          format?: ExportFormat;
          campaignId?: string | null;
        } | null;
        if (!body) return jsonResponse({ error: 'بدنه درخواست نامعتبر است.' }, 400);

        const format = body.format;
        if (!format || !ALLOWED_EXPORT_FORMATS.includes(format)) {
          return jsonResponse({ error: 'فرمت خروجی نامعتبر است.' }, 400);
        }

        const campaignId = body.campaignId && body.campaignId !== 'all' ? body.campaignId : null;

        let recordCount = 0;
        if (format === 'report_csv') {
          const campaigns = await listCampaigns(env.DB);
          recordCount = campaignId
            ? campaigns.filter((c) => c.id === campaignId).length
            : campaigns.length;
        } else {
          const confirmed = await getConfirmedPhonesForExport(env.DB, campaignId);
          recordCount = confirmed.length;
        }

        const job = await createExportJobRecord(env.DB, {
          campaignId,
          format,
          recordCount,
        });

        const downloadToken = await signWorkerToken(
          {
            sub: 'admin',
            scope: 'export_download',
            resourceId: job.id,
            exp: Date.now() + 15 * 60_000,
          },
          signingSecret
        );

        return jsonResponse(
          {
            job,
            downloadUrl: `/api/exports/${job.id}/download?token=${encodeURIComponent(downloadToken)}`,
            estimate: estimateExportDuration(recordCount),
          },
          201
        );
      }
    }

    // GET & PATCH /api/settings
    if (path === '/api/settings') {
      if (request.method === 'GET') {
        return jsonResponse({ settings: await getAppSettingsView(env.DB, origin, env) });
      }

      if (request.method === 'PATCH') {
        const body = (await request.json().catch(() => null)) as {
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
        } | null;
        if (!body) return jsonResponse({ error: 'بدنه درخواست نامعتبر است.' }, 400);

        if (body.action === 'purge_retention') {
          const days = Number.parseInt((await getSetting(env.DB, 'retention_days')) || '90', 10) || 90;
          const purged = await runRetentionCleanup(env.DB, days);
          return jsonResponse({
            purged,
            settings: await getAppSettingsView(env.DB, origin, env),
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
              not_own_contact:
                'رد شد: شناسه فرستنده با شناسه مالک شماره تماس مطابقت ندارد (اشتراک‌گذاری شماره دیگران مجاز نیست).',
              invalid_phone: 'رد شد: شماره تلفن ارسالی معتبر نیست.',
              missing_contact: 'رد شد: اطلاعات مخاطب ارسال نشده است.',
            };
            return jsonResponse(
              {
                accepted: false,
                reason: validation.reason,
                message: reasonMessages[validation.reason || ''] || 'پیام وب‌هوک نامعتبر بود.',
              },
              422
            );
          }

          const res = await recordTelegramConsentShare(env.DB, {
            updateId: validation.updateId,
            phoneE164: validation.phoneE164,
            campaignCode: body.testCampaignCode || null,
          });

          return jsonResponse({
            accepted: true,
            maskedPhone: redactPhoneForLog(validation.phoneE164),
            result: res.status,
          });
        }

        if (typeof body.adminPasscode === 'string' && body.adminPasscode.trim().length > 0) {
          if (body.adminPasscode.trim().length < 6) {
            return jsonResponse(
              { error: 'رمز عبور مدیر (ADMIN_PASSCODE) باید حداقل ۶ کاراکتر باشد.' },
              400
            );
          }
          await setSetting(
            env.DB,
            'admin_password_hash',
            await hashPasswordPbkdf2(body.adminPasscode.trim())
          );
        }
        if (typeof body.botUsername === 'string' && body.botUsername.trim()) {
          await setSetting(env.DB, 'bot_username', body.botUsername.trim().replace(/^@/, ''));
        }
        if (typeof body.botToken === 'string' && body.botToken.trim()) {
          await setSetting(env.DB, 'telegram_bot_token', body.botToken.trim());
        }
        if (typeof body.webhookSecret === 'string' && body.webhookSecret.trim()) {
          await setSetting(env.DB, 'telegram_webhook_secret', body.webhookSecret.trim());
        }
        if (typeof body.adminChatId === 'string') {
          await setSetting(env.DB, 'admin_chat_id', body.adminChatId.trim());
        }
        if (
          typeof body.retentionDays === 'number' &&
          body.retentionDays >= 1 &&
          body.retentionDays <= 3650
        ) {
          await setSetting(env.DB, 'retention_days', String(Math.round(body.retentionDays)));
        }

        return jsonResponse({ settings: await getAppSettingsView(env.DB, origin, env) });
      }
    }

    return jsonResponse({ error: 'مسیر درخواست یافت نشد.' }, 404);
    } catch (err) {
      console.error('Worker API error:', err);
      return jsonResponse({ error: 'خطای داخلی سرور کلودفلر D1 رخ داد.' }, 500);
    }
  },

  // Cron Trigger: clean up expired export links and retention-aged D1 records
  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    if (!env.DB) return;
    await ensureD1Seeded(env.DB);
    const retentionDays =
      Number.parseInt((await getSetting(env.DB, 'retention_days')) || '90', 10) || 90;
    await runRetentionCleanup(env.DB, retentionDays);
  },
};

export default worker;
