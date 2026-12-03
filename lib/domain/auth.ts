export function parseBearerToken(
  authHeader: string | null | undefined
): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const trimmed = authHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  return token.length >= 16 ? token : null;
}

export function validatePasscodeStrength(passcode: string): {
  valid: boolean;
  error?: string;
} {
  if (typeof passcode !== 'string' || passcode.trim().length < 6) {
    return {
      valid: false,
      error: 'رمز عبور مدیر باید حداقل ۶ کاراکتر باشد.',
    };
  }
  if (passcode.length > 128) {
    return {
      valid: false,
      error: 'رمز عبور نباید بیشتر از ۱۲۸ کاراکتر باشد.',
    };
  }
  return { valid: true };
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
