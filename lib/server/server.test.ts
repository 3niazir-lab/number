import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clearErrorLogs,
  createCampaign,
  createExportJobRecord,
  createIsolatedTestDb,
  deleteCampaign,
  getConfirmedNumbersForExport,
  importNotVerifiedBatch,
  insertErrorLog,
  listCampaigns,
  listErrorLogs,
  listVerifiedNumbers,
  loadExportArtifactBlob,
  recordTelegramOptIn,
  saveExportArtifactBlob,
} from './db';
import {
  claimInitialAdminPasscode,
  verifyAdminPasscode,
  verifySessionToken,
} from './auth';
import { extractPhoneColumnFromFile, generateConfirmedXlsxBuffer } from './excel';
import { redactSensitiveText } from './logger';

test('DB deduplicates imported numbers as not_verified and upgrades on opt-in', async () => {
  const db = await createIsolatedTestDb();
  const campaign = await createCampaign(db, 'تست کمپین اول', 'TEST_01');

  const importRes = await importNotVerifiedBatch(db, {
    campaignId: campaign.id,
    phonesE164: ['+989121112233', '+989351112233'],
    source: 'excel_import',
  });
  assert.equal(importRes.insertedCount, 2);

  // Re-importing same number is idempotent
  const duplicateRes = await importNotVerifiedBatch(db, {
    campaignId: campaign.id,
    phonesE164: ['+989121112233'],
    source: 'excel_import',
  });
  assert.equal(duplicateRes.insertedCount, 0);
  assert.equal(duplicateRes.alreadyExistsCount, 1);

  // Before opt-in, exportable confirmed numbers must be 0
  assert.equal((await getConfirmedNumbersForExport(db, campaign.id)).length, 0);

  // User shares own contact via Telegram bot -> upgrades to telegram_confirmed
  const optRes = await recordTelegramOptIn(db, {
    updateId: 50001,
    phoneE164: '+989121112233',
    campaignCode: 'TEST_01',
  });
  assert.equal(optRes.status, 'upgraded');

  // Same Telegram update_id is idempotent
  const replayRes = await recordTelegramOptIn(db, {
    updateId: 50001,
    phoneE164: '+989121112233',
    campaignCode: 'TEST_01',
  });
  assert.equal(replayRes.status, 'duplicate_update');

  const confirmed = await getConfirmedNumbersForExport(db, campaign.id);
  assert.equal(confirmed.length, 1);
  assert.equal(confirmed[0].phone_e164, '+989121112233');

  const all = await listVerifiedNumbers(db, { campaignId: campaign.id });
  assert.equal(all.total, 2);

  // Deleting campaign cascades records
  assert.equal(await deleteCampaign(db, campaign.id), true);
  assert.equal((await listCampaigns(db)).length, 0);
});

test('Admin passcode claim locks after first registration and issues valid session token', async () => {
  const db = await createIsolatedTestDb();
  const prevEnv = process.env.ADMIN_PASSCODE;
  delete process.env.ADMIN_PASSCODE;

  try {
    const claim = await claimInitialAdminPasscode('MySecretPass99', db);
    assert.equal(claim.ok, true);
    if (claim.ok) {
      assert.equal(await verifySessionToken(claim.token, db), true);
    }

    // Second claim must fail with 409
    const second = await claimInitialAdminPasscode('AnotherPass123', db);
    assert.equal(second.ok, false);

    // Wrong password fails
    const badLogin = await verifyAdminPasscode('WrongPass', db);
    assert.equal(badLogin.ok, false);

    // Correct password succeeds
    const goodLogin = await verifyAdminPasscode('MySecretPass99', db);
    assert.equal(goodLogin.ok, true);
  } finally {
    if (prevEnv !== undefined) {
      process.env.ADMIN_PASSCODE = prevEnv;
    }
  }
});

test('XLSX export generates single-sheet single-column workbook and parses back cleanly', async () => {
  const buf = await generateConfirmedXlsxBuffer([
    { phone_e164: '+989123456789', status: 'telegram_confirmed' },
    { phone_e164: '+989351112233', status: 'not_verified' },
  ]);

  const parsed = await extractPhoneColumnFromFile('verified.xlsx', buf);
  assert.deepEqual(parsed, ['+989123456789']);
});

test('Campaign target_count and error_logs persistence with redaction work accurately', async () => {
  const db = await createIsolatedTestDb();
  const cmp = await createCampaign(db, 'کمپین هدفمند', 'TARGET_01', 250);
  assert.equal(cmp.target_count, 250);

  const campaigns = await listCampaigns(db);
  assert.equal(campaigns[0].target_count, 250);

  const redacted = redactSensitiveText(
    'Failed calling https://api.telegram.org/bot123456:ABCdefGHIjklMNOpqrs/sendMessage with Bearer supersecrettoken123'
  );
  assert.equal(redacted.includes('123456:ABCdef'), false);
  assert.equal(redacted.includes('supersecrettoken123'), false);
  assert.equal(redacted.includes('bot[REDACTED_TOKEN]'), true);
  assert.equal(redacted.includes('Bearer [REDACTED]'), true);

  await insertErrorLog(db, {
    source: 'server_api',
    level: 'error',
    route: '/api/exports',
    statusCode: 500,
    message: 'خطا در خروجی تست',
    details: redacted,
  });

  await insertErrorLog(db, {
    source: 'telegram_api',
    level: 'warn',
    route: 'telegram:sendMessage',
    statusCode: 400,
    message: 'چت ادمین یافت نشد',
    details: null,
  });

  const allLogs = await listErrorLogs(db);
  assert.equal(allLogs.length, 2);

  const tgLogs = await listErrorLogs(db, { source: 'telegram_api', level: 'warn' });
  assert.equal(tgLogs.length, 1);
  assert.equal(tgLogs[0].route, 'telegram:sendMessage');

  const cleared = await clearErrorLogs(db);
  assert.equal(cleared, 2);
  assert.equal((await listErrorLogs(db)).length, 0);
});

test('Export job parent row allows artifact blob storage under strict foreign keys', async () => {
  const db = await createIsolatedTestDb();
  const exportId = 'exp-fk-test-1';

  await createExportJobRecord(db, {
    id: exportId,
    campaignId: null,
    format: 'csv',
    recordCount: 1,
    r2ObjectKey: `export_${exportId}.csv`,
    downloadToken: 'tok-abc',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  });

  const payload = Buffer.from('phone_e164\r\n+989123456789', 'utf8');
  await saveExportArtifactBlob(db, exportId, payload);

  const loaded = await loadExportArtifactBlob(db, exportId);
  assert.ok(loaded);
  assert.equal(loaded.toString('utf8'), 'phone_e164\r\n+989123456789');
});


