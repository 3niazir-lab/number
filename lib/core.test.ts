import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toAsciiDigits,
  normalizeToE164,
  maskPhoneE164,
  generatePhoneRange,
} from './phone';
import {
  validateTelegramWebhookUpdate,
  redactPhoneForLog,
  buildRequestContactReplyMarkup,
} from './telegram';
import {
  buildTxtExport,
  buildCsvExport,
  buildCampaignReportCsv,
  buildXlsxExport,
  parseSpreadsheetImport,
} from './export-formats';
import {
  hashPasswordScrypt,
  verifyPasswordScrypt,
  signToken,
  verifyToken,
} from './auth';

test('toAsciiDigits converts Persian and Arabic digits to ASCII', () => {
  assert.equal(toAsciiDigits('۰۹۱۲۳۴۵۶۷۸۹'), '09123456789');
  assert.equal(toAsciiDigits('٠٩١٢٣٤٥٦٧٨٩'), '09123456789');
});

test('normalizeToE164 handles Iranian and international formats', () => {
  assert.equal(normalizeToE164('09123456789'), '+989123456789');
  assert.equal(normalizeToE164('۰۹۱۲-۳۴۵-۶۷۸۹'), '+989123456789');
  assert.equal(normalizeToE164('00989123456789'), '+989123456789');
  assert.equal(normalizeToE164('+989123456789'), '+989123456789');
  assert.equal(normalizeToE164('989351112233'), '+989351112233');
  assert.equal(normalizeToE164('+447911123456'), '+447911123456');
  assert.equal(normalizeToE164('abc123'), null);
  assert.equal(normalizeToE164('123'), null);
});

test('maskPhoneE164 hides middle digits for dashboard privacy', () => {
  assert.equal(maskPhoneE164('+989123456789'), '+98912•••6789');
  assert.equal(redactPhoneForLog('+989351112233'), '+98935•••2233');
});

test('generatePhoneRange creates normalized E.164 range and enforces bounds', () => {
  const res = generatePhoneRange({
    prefix: '۰۹۱۲',
    startNumber: '0000001',
    endNumber: '0000005',
  });
  assert.equal(res.ok, true);
  assert.equal(res.totalCount, 5);
  assert.deepEqual(res.numbers, [
    '+989120000001',
    '+989120000002',
    '+989120000003',
    '+989120000004',
    '+989120000005',
  ]);

  const reversed = generatePhoneRange({
    prefix: '0912',
    startNumber: '0000010',
    endNumber: '0000005',
  });
  assert.equal(reversed.ok, false);

  const mismatchedLen = generatePhoneRange({
    prefix: '0912',
    startNumber: '100',
    endNumber: '1000',
  });
  assert.equal(mismatchedLen.ok, false);
});

test('validateTelegramWebhookUpdate accepts only own contact shares', () => {
  const valid = validateTelegramWebhookUpdate({
    update_id: 1001,
    message: {
      from: { id: 555123, first_name: 'Ali', username: 'ali_user' },
      contact: { phone_number: '09121234567', user_id: 555123, first_name: 'Ali' },
    },
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.phoneE164, '+989121234567');
  assert.equal((valid as unknown as Record<string, unknown>).user_id, undefined);

  const thirdParty = validateTelegramWebhookUpdate({
    update_id: 1002,
    message: {
      from: { id: 555123 },
      contact: { phone_number: '09129998877', user_id: 999888 },
    },
  });
  assert.equal(thirdParty.valid, false);
  assert.equal(thirdParty.reason, 'not_own_contact');

  const startCmd = validateTelegramWebhookUpdate({
    update_id: 1003,
    message: {
      from: { id: 555123 },
      text: '/start CAMP-2026',
    },
  });
  assert.equal(startCmd.valid, false);
  assert.equal(startCmd.reason, 'start_command');
  assert.equal(startCmd.campaignCode, 'CAMP-2026');

  const markup = buildRequestContactReplyMarkup();
  assert.equal(markup.keyboard[0][0].request_contact, true);
});

test('TXT, CSV, Campaign CSV, and XLSX round-trip export & import work cleanly', () => {
  const confirmed = ['+989121112233', '+989354445566'];

  const txt = buildTxtExport(confirmed);
  assert.equal(txt, '+989121112233\n+989354445566');

  const csv = buildCsvExport(confirmed);
  assert.equal(csv, 'phone_e164\r\n+989121112233\r\n+989354445566');

  const reportCsv = buildCampaignReportCsv([
    {
      campaignName: 'کمپین تست',
      campaignCode: 'CMP-1',
      status: 'collecting',
      confirmedCount: 2,
      notVerifiedCount: 5,
      createdAt: '2026-12-01T10:00:00Z',
    },
  ]);
  assert.ok(reportCsv.startsWith('\uFEFFcampaign_name,'));
  assert.ok(reportCsv.includes('کمپین تست'));

  const xlsxBytes = buildXlsxExport(confirmed);
  assert.ok(xlsxBytes instanceof Uint8Array);
  assert.ok(xlsxBytes.length > 200);

  const parsedXlsx = parseSpreadsheetImport(xlsxBytes, 'verified.xlsx');
  assert.deepEqual(parsedXlsx.validNumbers, confirmed);
  assert.equal(parsedXlsx.duplicateInFile, 0);

  const csvWithDupes = new TextEncoder().encode(
    'شماره تلفن\n09121112233\n+989121112233\n۰۹۳۵۴۴۴۵۵۶۶\ninvalid_phone\n'
  );
  const parsedCsv = parseSpreadsheetImport(csvWithDupes, 'list.csv');
  assert.deepEqual(parsedCsv.validNumbers, confirmed);
  assert.equal(parsedCsv.duplicateInFile, 1);
  assert.equal(parsedCsv.invalidRows, 1);
});

test('scrypt password hashing and HMAC tokens verify and reject tampering', () => {
  const hash = hashPasswordScrypt('MyStrongPass!1405');
  assert.equal(verifyPasswordScrypt('MyStrongPass!1405', hash), true);
  assert.equal(verifyPasswordScrypt('WrongPass', hash), false);

  const now = 1_700_000_000_000;
  const token = signToken({ sub: 'admin', scope: 'admin', exp: now + 60_000 });
  assert.ok(verifyToken(token, 'admin', now + 1000));
  assert.equal(verifyToken(token, 'export_download', now + 1000), null);
  assert.equal(verifyToken(token, 'admin', now + 120_000), null);
  assert.equal(verifyToken(token + 'x', 'admin', now + 1000), null);
});

test('Cloudflare Worker handles full D1-only lifecycle without R2 or Queues', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { DatabaseSync } = await import('node:sqlite');
  const { default: worker } = await import('../cloudflare/src/index');

  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const schemaSql = fs.readFileSync(
    path.join(process.cwd(), 'cloudflare/migrations/0001_init.sql'),
    'utf8'
  );
  sqlite.exec(schemaSql);

  const createStmt = (sql: string, bound: unknown[] = []): D1PreparedStatement => ({
    bind(...values: unknown[]) {
      return createStmt(sql, values.map((v) => (v === undefined ? null : v)));
    },
    async first<T = unknown>() {
      const row = sqlite.prepare(sql).get(...(bound as never[]));
      return (row as T | undefined) ?? null;
    },
    async run<T = unknown>() {
      const info = sqlite.prepare(sql).run(...(bound as never[]));
      return {
        results: [] as T[],
        meta: { changes: Number(info.changes) },
      };
    },
    async all<T = unknown>() {
      const rows = sqlite.prepare(sql).all(...(bound as never[]));
      return {
        results: rows as T[],
        meta: { changes: 0 },
      };
    },
  });

  const db: D1Database = {
    prepare(query: string) {
      return createStmt(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]) {
      const out: D1Result<T>[] = [];
      for (const s of statements) {
        out.push(await s.run<T>());
      }
      return out;
    },
  };

  const env = {
    DB: db,
    ASSETS: {
      async fetch(req: Request) {
        return new Response(`STATIC_OK:${new URL(req.url).pathname}`, { status: 200 });
      },
    },
    BOT_USERNAME: 'OptInVerifyBot',
    TELEGRAM_WEBHOOK_SECRET: 'cf-test-webhook-secret',
    TELEGRAM_ADMIN_CHAT_ID: '12345678',
  };

  // 1. Non-API path delegates to ASSETS
  const assetRes = await worker.fetch(new Request('https://worker.example.com/'), env);
  assert.equal(assetRes.status, 200);
  assert.equal(await assetRes.text(), 'STATIC_OK:/');

  // 2. First-run auth claim + login
  const authStatusRes = await worker.fetch(new Request('https://worker.example.com/api/auth'), env);
  const authStatus = (await authStatusRes.json()) as { needsClaim: boolean };
  assert.equal(authStatus.needsClaim, true);

  const claimRes = await worker.fetch(
    new Request('https://worker.example.com/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'claim', password: 'StrongWorkerPassword!' }),
    }),
    env
  );
  assert.equal(claimRes.status, 200);
  const { token: adminToken } = (await claimRes.json()) as { token: string };
  assert.ok(adminToken);

  const authHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  // 3. Overview returns seeded campaigns & D1 metrics
  const overviewRes = await worker.fetch(
    new Request('https://worker.example.com/api/overview', { headers: authHeaders }),
    env
  );
  assert.equal(overviewRes.status, 200);
  const overview = (await overviewRes.json()) as {
    campaigns: Array<{ id: string; code: string }>;
    metrics: { confirmed_count: number };
    settings: { adminChatId: string; hasWebhookSecret: boolean };
  };
  assert.ok(overview.campaigns.length >= 3);
  assert.equal(overview.settings.adminChatId, '12345678');
  assert.equal(overview.settings.hasWebhookSecret, true);

  // 4. Range builder + D1 integrity check
  const targetCampaignId = overview.campaigns[0].id;
  const rangeRes = await worker.fetch(
    new Request('https://worker.example.com/api/numbers/range', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        campaignId: targetCampaignId,
        prefix: '0912',
        startNumber: '7770001',
        endNumber: '7770005',
      }),
    }),
    env
  );
  assert.equal(rangeRes.status, 200);
  const rangeJson = (await rangeRes.json()) as { insertedCount: number; statusAssigned: string };
  assert.equal(rangeJson.insertedCount, 5);
  assert.equal(rangeJson.statusAssigned, 'not_verified');

  const checkRes = await worker.fetch(
    new Request('https://worker.example.com/api/numbers/check', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ campaignId: 'all' }),
    }),
    env
  );
  assert.equal(checkRes.status, 200);
  const checkJson = (await checkRes.json()) as { totalScanned: number; validE164Count: number };
  assert.equal(checkJson.totalScanned, checkJson.validE164Count);
  assert.ok(checkJson.totalScanned >= 21);

  // 5. Telegram Webhook upgrades number strictly when contact.user_id === from.id
  const webhookRes = await worker.fetch(
    new Request('https://worker.example.com/api/webhook/telegram/cf-test-webhook-secret', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        update_id: 90001,
        message: {
          from: { id: 424242 },
          contact: { phone_number: '09127770001', user_id: 424242 },
        },
      }),
    }),
    env
  );
  assert.equal(webhookRes.status, 200);
  const webhookJson = (await webhookRes.json()) as { accepted: boolean; status: string };
  assert.equal(webhookJson.accepted, true);
  assert.equal(webhookJson.status, 'upgraded');

  // 6. Export XLSX and Campaign CSV directly from D1 without R2
  const exportRes = await worker.fetch(
    new Request('https://worker.example.com/api/exports', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ format: 'xlsx', campaignId: 'all' }),
    }),
    env
  );
  assert.equal(exportRes.status, 201);
  const exportJson = (await exportRes.json()) as { downloadUrl: string };

  const dlRes = await worker.fetch(
    new Request(`https://worker.example.com${exportJson.downloadUrl}`),
    env
  );
  assert.equal(dlRes.status, 200);
  const dlBytes = new Uint8Array(await dlRes.arrayBuffer());
  const parsedExport = parseSpreadsheetImport(dlBytes, 'exported.xlsx');
  assert.ok(parsedExport.validNumbers.includes('+989127770001'));
});
