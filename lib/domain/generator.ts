import { normalizeToE164, toAsciiDigits } from './phone';

export const MAX_GENERATOR_BATCH = 50_000;

export type GeneratedNumberFormat = 'e164' | 'local_zero' | 'digits_only';
export type GeneratorOrder = 'asc' | 'desc' | 'shuffle';

export interface RangeGeneratorInput {
  mode: 'full_range' | 'prefix_range';
  startNumber: string;
  endNumber: string;
  prefix?: string;
  rangeStart?: string;
  rangeEnd?: string;
  step?: number;
  format?: GeneratedNumberFormat;
  order?: GeneratorOrder;
  countryCode?: string;
}

export interface RangeValidationResult {
  ok: true;
  startBigInt: bigint;
  endBigInt: bigint;
  stepBigInt: bigint;
  digitLength: number;
  totalCount: number;
  countryCode: string;
}

export type RangeValidationOutcome =
  | RangeValidationResult
  | { ok: false; error: string };

function cleanDigits(raw: string): string {
  return toAsciiDigits(String(raw ?? '')).replace(/[^\d]/g, '');
}

/**
 * Validates start/end inputs for sequential phone number range generation.
 * Supports full start/end numbers or prefix + numeric range (auto zero-padded).
 */
export function validateRangeInput(
  input: RangeGeneratorInput
): RangeValidationOutcome {
  const stepNum = Math.floor(Number(input.step ?? 1));
  if (!Number.isFinite(stepNum) || stepNum < 1 || stepNum > 1_000_000) {
    return { ok: false, error: 'گام افزایش باید عددی بین ۱ تا ۱٬۰۰۰٬۰۰۰ باشد.' };
  }

  let startLocalDigits = '';
  let endLocalDigits = '';

  if (input.mode === 'prefix_range') {
    const cleanPrefix = cleanDigits(input.prefix ?? '');
    const rStart = cleanDigits(input.rangeStart ?? '');
    const rEnd = cleanDigits(input.rangeEnd ?? '');

    if (cleanPrefix.length < 2 || cleanPrefix.length > 8) {
      return {
        ok: false,
        error: 'سرشماره باید بین ۲ تا ۸ رقم باشد (مثلاً 0912 یا 98912).',
      };
    }
    if (!rStart || !rEnd) {
      return {
        ok: false,
        error: 'مقدار شروع و پایان بازه عددی باید وارد شود.',
      };
    }

    const suffixWidth = Math.max(rStart.length, rEnd.length);
    const paddedStart = rStart.padStart(suffixWidth, '0');
    const paddedEnd = rEnd.padStart(suffixWidth, '0');

    startLocalDigits = `${cleanPrefix}${paddedStart}`;
    endLocalDigits = `${cleanPrefix}${paddedEnd}`;
  } else {
    const normStart = normalizeToE164(
      input.startNumber,
      input.countryCode ?? '+98'
    );
    const normEnd = normalizeToE164(
      input.endNumber,
      input.countryCode ?? '+98'
    );

    if (!normStart || !normEnd) {
      return {
        ok: false,
        error:
          'شماره شروع یا پایان معتبر نیست. از فرمت استاندارد مانند 09120000000 یا +989120000000 استفاده کنید.',
      };
    }

    startLocalDigits = normStart.slice(1); // digits without '+'
    endLocalDigits = normEnd.slice(1);
  }

  // Normalize prefix_range into E.164 digits too so validation is unified
  const e164Start = normalizeToE164(
    startLocalDigits.startsWith('98')
      ? `+${startLocalDigits}`
      : startLocalDigits,
    input.countryCode ?? '+98'
  );
  const e164End = normalizeToE164(
    endLocalDigits.startsWith('98') ? `+${endLocalDigits}` : endLocalDigits,
    input.countryCode ?? '+98'
  );

  if (!e164Start || !e164End) {
    return {
      ok: false,
      error:
        'طول یا ساختار شماره حاصل از سرشماره و بازه با استاندارد E.164 مطابقت ندارد (مثلاً 0912 + ۷ رقم).',
    };
  }

  const startDigits = e164Start.slice(1);
  const endDigits = e164End.slice(1);

  if (startDigits.length !== endDigits.length) {
    return {
      ok: false,
      error: 'شماره شروع و شماره پایان باید هم‌طول باشند.',
    };
  }

  const startBigInt = BigInt(startDigits);
  const endBigInt = BigInt(endDigits);
  const stepBigInt = BigInt(stepNum);

  if (startBigInt > endBigInt) {
    return {
      ok: false,
      error: 'شماره شروع نباید بزرگ‌تر از شماره پایان باشد.',
    };
  }

  const countBig = (endBigInt - startBigInt) / stepBigInt + BigInt(1);
  if (countBig > BigInt(MAX_GENERATOR_BATCH)) {
    return {
      ok: false,
      error: `حداکثر تعداد قابل تولید در هر مرحله ${MAX_GENERATOR_BATCH.toLocaleString('fa-IR')} شماره است (بازه فعلی: ${countBig.toLocaleString('fa-IR')}).`,
    };
  }

  return {
    ok: true,
    startBigInt,
    endBigInt,
    stepBigInt,
    digitLength: startDigits.length,
    totalCount: Number(countBig),
    countryCode: input.countryCode ?? '+98',
  };
}

export function formatE164Digits(
  e164Digits: string,
  format: GeneratedNumberFormat
): string {
  if (format === 'digits_only') {
    return e164Digits;
  }
  if (format === 'local_zero') {
    if (e164Digits.startsWith('98')) {
      return `0${e164Digits.slice(2)}`;
    }
    return e164Digits;
  }
  return `+${e164Digits}`;
}

/**
 * Generates formatted phone numbers from validated range parameters.
 * Returns both formatted display strings and canonical E.164 values.
 */
export function generatePhoneRange(input: RangeGeneratorInput):
  | {
      ok: true;
      formatted: string[];
      e164List: string[];
      totalCount: number;
    }
  | { ok: false; error: string } {
  const validated = validateRangeInput(input);
  if (!validated.ok) return validated;

  const format = input.format ?? 'e164';
  const order = input.order ?? 'asc';
  const e164List: string[] = [];

  for (
    let cur = validated.startBigInt;
    cur <= validated.endBigInt;
    cur += validated.stepBigInt
  ) {
    const digits = cur.toString().padStart(validated.digitLength, '0');
    e164List.push(`+${digits}`);
  }

  if (order === 'desc') {
    e164List.reverse();
  } else if (order === 'shuffle') {
    for (let i = e164List.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = e164List[i];
      e164List[i] = e164List[j];
      e164List[j] = tmp;
    }
  }

  const formatted = e164List.map((e164) =>
    formatE164Digits(e164.slice(1), format)
  );

  return {
    ok: true,
    formatted,
    e164List,
    totalCount: formatted.length,
  };
}
