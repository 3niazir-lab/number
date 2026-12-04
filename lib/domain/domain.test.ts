import test from 'node:test';
import assert from 'node:assert/strict';

import {
  deduplicatePhoneNumbers,
  maskPhoneE164,
  normalizeToE164,
  toAsciiDigits,
} from './phone';
import {
  buildTelegramBotDeepLink,
  extractStartCampaignCode,
  validateOwnContactUpdate,
  verifyWebhookSecretHeader,
} from './telegram';
import {
  buildXlsxRows,
  estimateQueueProcessing,
  filterConfirmedNumbers,
  formatCampaignReportCsv,
  formatCsvExport,
  formatTxtExport,
} from './exports';
import { parseBearerToken, validatePasscodeStrength } from './auth';
import { generatePhoneRange, validateRangeInput } from './generator';
import { calculateCampaignProgress } from './campaign';

test('toAsciiDigits converts Persian and Arabic-Indic digits', () => {
  assert.equal(toAsciiDigits('۰۹۱۲۳۴۵۶۷۸۹'), '09123456789');
  assert.equal(toAsciiDigits('٠٩١٢٣٤٥٦٧٨٩'), '09123456789');
});

test('normalizeToE164 handles Iranian and international formats', () => {
  assert.equal(normalizeToE164('09123456789'), '+989123456789');
  assert.equal(normalizeToE164('۰۹۱۲-۳۴۵-۶۷۸۹'), '+989123456789');
  assert.equal(normalizeToE164('00989123456789'), '+989123456789');
  assert.equal(normalizeToE164('+98 912 345 6789'), '+989123456789');
  assert.equal(normalizeToE164('9123456789'), '+989123456789');
  assert.equal(normalizeToE164('+447911123456'), '+447911123456');
  assert.equal(normalizeToE164('091234'), null);
  assert.equal(normalizeToE164('invalid'), null);
});

test('maskPhoneE164 masks middle digits cleanly', () => {
  assert.equal(maskPhoneE164('+989123456789'), '+98912***6789');
  assert.equal(maskPhoneE164('short'), '***');
});

test('deduplicatePhoneNumbers normalizes and removes duplicates', () => {
  const res = deduplicatePhoneNumbers([
    '09123456789',
    '+989123456789',
    '۰۹۱۲۳۴۵۶۷۸۹',
    '09351112233',
    'not-a-phone',
  ]);
  assert.deepEqual(res.validUnique, ['+989123456789', '+989351112233']);
  assert.equal(res.duplicateCount, 2);
  assert.equal(res.invalidCount, 1);
});

test('validateOwnContactUpdate accepts sender own contact and discards Telegram PII', () => {
  const res = validateOwnContactUpdate(
    {
      update_id: 9001,
      message: {
        message_id: 1,
        from: { id: 123456789, is_bot: false, username: 'ali_user' },
        contact: {
          phone_number: '09123456789',
          user_id: 123456789,
          first_name: 'Ali',
          last_name: 'Test',
        },
      },
    },
    'CMP-AUTUMN'
  );

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.updateId, 9001);
    assert.equal(res.phoneE164, '+989123456789');
    assert.equal(res.campaignCode, 'CMP-AUTUMN');
    assert.equal('user_id' in res, false);
    assert.equal('username' in res, false);
    assert.equal('first_name' in res, false);
  }
});

test('validateOwnContactUpdate rejects contact belonging to another person', () => {
  const res = validateOwnContactUpdate({
    update_id: 9002,
    message: {
      message_id: 2,
      from: { id: 111111, is_bot: false },
      contact: {
        phone_number: '+989123456789',
        user_id: 999999,
      },
    },
  });

  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.reason, 'not_own_contact');
  }
});

test('webhook secret verification and deep link helpers work strictly', () => {
  assert.equal(verifyWebhookSecretHeader('secret123', 'secret123'), true);
  assert.equal(verifyWebhookSecretHeader('secret124', 'secret123'), false);
  assert.equal(verifyWebhookSecretHeader(null, 'secret123'), false);
  assert.equal(extractStartCampaignCode('/start CMP_2026'), 'CMP_2026');
  assert.equal(
    buildTelegramBotDeepLink('@MyOptInBot', 'CMP_2026'),
    'https://t.me/MyOptInBot?start=CMP_2026'
  );
});

test('export formatters strictly export only telegram_confirmed numbers', () => {
  const rows = [
    { phone_e164: '+989123456789', status: 'telegram_confirmed' as const },
    { phone_e164: '+989351112233', status: 'not_verified' as const },
    { phone_e164: '+989123456789', status: 'telegram_confirmed' as const },
    { phone_e164: '+989190001122', status: 'telegram_confirmed' as const },
  ];

  assert.deepEqual(filterConfirmedNumbers(rows), [
    '+989123456789',
    '+989190001122',
  ]);
  assert.equal(formatTxtExport(rows), '+989123456789\n+989190001122');
  assert.equal(
    formatCsvExport(rows),
    'phone_e164\r\n+989123456789\r\n+989190001122'
  );
  assert.deepEqual(buildXlsxRows(rows), [
    { 'Phone Number': '+989123456789' },
    { 'Phone Number': '+989190001122' },
  ]);
});

test('formatCampaignReportCsv neutralizes formula injection', () => {
  const csv = formatCampaignReportCsv([
    {
      name: '=CMD("calc")',
      code: 'CMP_01',
      status: 'collecting',
      confirmed_count: 10,
      not_verified_count: 5,
      total_count: 15,
      created_at: '2026-12-01T10:00:00Z',
    },
  ]);
  assert.ok(csv.includes('"\'=CMD(""calc"")"'));
});

test('estimateQueueProcessing calculates only queue and export times', () => {
  const est = estimateQueueProcessing(2500, 15000);
  assert.equal(est.estimatedQueueSeconds, 3);
  assert.equal(est.estimatedExportSeconds, 2);
  assert.equal(est.totalProcessingSeconds, 5);
});

test('auth helpers validate bearer tokens and passcodes', () => {
  assert.equal(parseBearerToken('Bearer abcdef1234567890'), 'abcdef1234567890');
  assert.equal(parseBearerToken('Bearer short'), null);
  assert.equal(validatePasscodeStrength('12345').valid, false);
  assert.equal(validatePasscodeStrength('securePass99').valid, true);
});

test('generatePhoneRange generates sequential E.164 and local formats from full range', () => {
  const res = generatePhoneRange({
    mode: 'full_range',
    startNumber: '۰۹۱۲۰۰۰۰۰۰۰',
    endNumber: '۰۹۱۲۰۰۰۰۰۰۴',
    step: 2,
    format: 'e164',
    order: 'asc',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.formatted, [
      '+989120000000',
      '+989120000002',
      '+989120000004',
    ]);
    assert.equal(res.totalCount, 3);
  }
});

test('generatePhoneRange handles prefix + zero-padded range and rejects oversized ranges', () => {
  const res = generatePhoneRange({
    mode: 'prefix_range',
    startNumber: '',
    endNumber: '',
    prefix: '0935',
    rangeStart: '0000010',
    rangeEnd: '0000012',
    step: 1,
    format: 'local_zero',
    order: 'desc',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.formatted, [
      '09350000012',
      '09350000011',
      '09350000010',
    ]);
  }

  const tooBig = validateRangeInput({
    mode: 'full_range',
    startNumber: '09120000000',
    endNumber: '09120100000',
    step: 1,
  });
  assert.equal(tooBig.ok, false);
});

test('calculateCampaignProgress computes target-based and ratio-based progress', () => {
  const withTarget = calculateCampaignProgress({
    confirmed_count: 25,
    not_verified_count: 15,
    total_count: 40,
    target_count: 50,
  });
  assert.equal(withTarget.mode, 'target');
  assert.equal(withTarget.progressPercent, 50);
  assert.equal(withTarget.remainingToTarget, 25);
  assert.equal(withTarget.confirmedSharePercent, 63);

  const withoutTarget = calculateCampaignProgress({
    confirmed_count: 3,
    not_verified_count: 7,
    total_count: 10,
    target_count: null,
  });
  assert.equal(withoutTarget.mode, 'ratio');
  assert.equal(withoutTarget.progressPercent, 30);
  assert.equal(withoutTarget.remainingToTarget, null);

  const empty = calculateCampaignProgress({
    confirmed_count: 0,
    not_verified_count: 0,
    total_count: 0,
    target_count: null,
  });
  assert.equal(empty.progressPercent, 0);
  assert.equal(empty.confirmedSharePercent, 0);
});


