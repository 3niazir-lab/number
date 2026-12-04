/**
 * Pure phone normalization, masking, and prefix/range generation utilities.
 * Compatible with Cloudflare Workers, Node.js, and Browser runtimes.
 */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toAsciiDigits(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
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
 * Normalizes a phone number string to E.164 format.
 * Handles Iranian local formats (0912..., 912..., 0098912..., +98912...)
 * as well as international E.164 strings.
 * Returns null if invalid.
 */
export function normalizeToE164(raw: string, defaultCountryCode = '98'): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const ascii = toAsciiDigits(raw).trim();
  if (!ascii) return null;

  // Strip spaces, dashes, parentheses, dots
  let cleaned = ascii.replace(/[\s\-().\u200c\u200f\u200e]/g, '');
  if (!cleaned) return null;

  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1);
    if (!/^[1-9]\d{6,14}$/.test(digits)) return null;
    // Fix common mistake +980912... -> +98912...
    if (defaultCountryCode === '98' && /^9809\d{9}$/.test(digits)) {
      return '+98' + digits.slice(3);
    }
    return '+' + digits;
  }

  // Only digits remain
  if (!/^\d+$/.test(cleaned)) return null;

  // Iranian national mobile format 09XXXXXXXXX (11 digits)
  if (defaultCountryCode === '98') {
    if (/^09\d{9}$/.test(cleaned)) {
      return '+98' + cleaned.slice(1);
    }
    // 9XXXXXXXXX (10 digits starting with 9)
    if (/^9\d{9}$/.test(cleaned)) {
      return '+98' + cleaned;
    }
    // 989XXXXXXXXX (12 digits)
    if (/^989\d{9}$/.test(cleaned)) {
      return '+' + cleaned;
    }
    // 0098 handled above; handle 9809XXXXXXXXX
    if (/^9809\d{9}$/.test(cleaned)) {
      return '+98' + cleaned.slice(3);
    }
  }

  // Generic E.164 fallback if user omitted '+' and supplied country code
  if (/^[1-9]\d{7,14}$/.test(cleaned)) {
    return '+' + cleaned;
  }

  return null;
}

/**
 * Masks an E.164 phone number for privacy in the dashboard.
 * Example: +989123456789 -> +98912•••6789
 */
export function maskPhoneE164(phoneE164: string): string {
  if (!phoneE164) return '';
  const normalized = phoneE164.trim();
  if (normalized.length <= 7) {
    return normalized.slice(0, 3) + '•••';
  }
  const head = normalized.slice(0, 6);
  const tail = normalized.slice(-4);
  return `${head}•••${tail}`;
}

export interface PhoneRangeInput {
  prefix: string;
  startNumber: string;
  endNumber: string;
  defaultCountryCode?: string;
  maxLimit?: number;
}

export interface PhoneRangeResult {
  ok: boolean;
  error?: string;
  numbers: string[];
  totalCount: number;
  normalizedPrefix: string;
}

/**
 * Safely generates a normalized, deduplicated list of E.164 phone numbers
 * from a prefix and start..end numeric range.
 * These numbers are strictly stored as `not_verified` (pending consent)
 * and are NEVER probed against Telegram.
 */
export function generatePhoneRange(input: PhoneRangeInput): PhoneRangeResult {
  const maxLimit = input.maxLimit ?? 10000;
  const defaultCC = input.defaultCountryCode ?? '98';

  const prefixAscii = toAsciiDigits(input.prefix).replace(/[\s\-().]/g, '');
  const startAscii = toAsciiDigits(input.startNumber).replace(/[\s\-().]/g, '');
  const endAscii = toAsciiDigits(input.endNumber).replace(/[\s\-().]/g, '');

  if (!prefixAscii) {
    return { ok: false, error: 'سرشماره نمی‌تواند خالی باشد.', numbers: [], totalCount: 0, normalizedPrefix: '' };
  }
  if (!/^\+?\d+$/.test(prefixAscii)) {
    return { ok: false, error: 'سرشماره فقط باید شامل ارقام و علامت + باشد.', numbers: [], totalCount: 0, normalizedPrefix: '' };
  }
  if (!/^\d+$/.test(startAscii) || !/^\d+$/.test(endAscii)) {
    return { ok: false, error: 'شماره شروع و پایان باید فقط شامل ارقام باشند.', numbers: [], totalCount: 0, normalizedPrefix: '' };
  }
  if (startAscii.length !== endAscii.length) {
    return { ok: false, error: 'طول ارقام شروع و پایان باید یکسان باشد (مثلاً 0000001 تا 0000500).', numbers: [], totalCount: 0, normalizedPrefix: '' };
  }

  const startVal = BigInt(startAscii);
  const endVal = BigInt(endAscii);
  if (endVal < startVal) {
    return { ok: false, error: 'شماره پایان باید بزرگ‌تر یا مساوی شماره شروع باشد.', numbers: [], totalCount: 0, normalizedPrefix: '' };
  }

  const countBig = endVal - startVal + BigInt(1);
  if (countBig > BigInt(maxLimit)) {
    return {
      ok: false,
      error: `حداکثر تعداد مجاز در هر مرحله ${maxLimit.toLocaleString('fa-IR')} شماره است.`,
      numbers: [],
      totalCount: Number(countBig),
      normalizedPrefix: prefixAscii,
    };
  }

  const padLen = startAscii.length;
  const count = Number(countBig);
  const unique = new Set<string>();

  for (let i = 0; i < count; i++) {
    const suffix = (startVal + BigInt(i)).toString().padStart(padLen, '0');
    const candidate = `${prefixAscii}${suffix}`;
    const e164 = normalizeToE164(candidate, defaultCC);
    if (!e164) {
      return {
        ok: false,
        error: `ترکیب سرشماره و بازه (${candidate}) یک شماره E.164 معتبر نمی‌سازد.`,
        numbers: [],
        totalCount: 0,
        normalizedPrefix: prefixAscii,
      };
    }
    unique.add(e164);
  }

  return {
    ok: true,
    numbers: Array.from(unique),
    totalCount: unique.size,
    normalizedPrefix: prefixAscii,
  };
}
