import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCampaign,
  createIsolatedTestDb,
  deleteCampaign,
  getConfirmedNumbersForExport,
  importNotVerifiedBatch,
  listCampaigns,
  listVerifiedNumbers,
  recordTelegramOptIn,
} from './db';
import {
  claimInitialAdminPasscode,
  verifyAdminPasscode,
  verifySessionToken,
} from './auth';
import { extractPhoneColumnFromFile, generateConfirmedXlsxBuffer } from './excel';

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
