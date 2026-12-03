const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Converts Persian/Arabic numerals to ASCII digits and strips whitespace/formatting.
 */
export function toAsciiDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Normalizes a phone number string to E.164 format (defaulting local Iran numbers to +98).
 * Returns null if the phone number cannot be safely normalized.
 */
export function normalizeToE164(
  raw: string,
  defaultCountryCode = '+98'
): string | null {
  if (!raw || typeof raw !== 'string') return null;

  const ascii = toAsciiDigits(raw).trim();
  const stripped = ascii.replace(/[\s\-().\u200c\u200f\u202a-\u202e]/g, '');

  if (!stripped) return null;

  let candidate = stripped;
  const cleanCc = defaultCountryCode.startsWith('+')
    ? defaultCountryCode
    : `+${defaultCountryCode}`;
  const ccDigits = cleanCc.slice(1);

  if (candidate.startsWith('00')) {
    candidate = `+${candidate.slice(2)}`;
  } else if (candidate.startsWith('+')) {
    // Keep as-is for validation below
  } else if (candidate.startsWith('0')) {
    // Local format e.g. 09123456789 -> +989123456789
    candidate = `${cleanCc}${candidate.slice(1)}`;
  } else if (
    ccDigits === '98' &&
    candidate.length === 10 &&
    candidate.startsWith('9')
  ) {
    candidate = `+98${candidate}`;
  } else if (candidate.startsWith(ccDigits) && candidate.length >= 10) {
    candidate = `+${candidate}`;
  } else {
    return null;
  }

  // Strict E.164 validation: + followed by 8 to 15 digits, first digit 1-9
  if (!/^\+[1-9]\d{7,14}$/.test(candidate)) {
    return null;
  }

  // Additional validation for +98 Iranian mobile numbers (must be +989 followed by 9 digits)
  if (candidate.startsWith('+989') && candidate.length !== 13) {
    return null;
  }

  return candidate;
}

/**
 * Masks an E.164 phone number for dashboard display by default.
 * Example: +989123456789 -> +98912***6789
 */
export function maskPhoneE164(phoneE164: string): string {
  if (!phoneE164 || phoneE164.length < 8) return '***';
  const prefix = phoneE164.slice(0, 6);
  const suffix = phoneE164.slice(-4);
  if (phoneE164.length <= 10) {
    return `${phoneE164.slice(0, 4)}***${phoneE164.slice(-2)}`;
  }
  return `${prefix}***${suffix}`;
}

export interface DeduplicationResult {
  validUnique: string[];
  invalidCount: number;
  duplicateCount: number;
  totalProcessed: number;
}

/**
 * Normalizes and deduplicates a batch of raw phone numbers in memory.
 */
export function deduplicatePhoneNumbers(
  rawList: string[],
  defaultCountryCode = '+98'
): DeduplicationResult {
  const seen = new Set<string>();
  let invalidCount = 0;
  let duplicateCount = 0;

  for (const raw of rawList) {
    const normalized = normalizeToE164(raw, defaultCountryCode);
    if (!normalized) {
      if (String(raw ?? '').trim().length > 0) {
        invalidCount += 1;
      }
      continue;
    }
    if (seen.has(normalized)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(normalized);
  }

  return {
    validUnique: Array.from(seen),
    invalidCount,
    duplicateCount,
    totalProcessed: rawList.length,
  };
}
