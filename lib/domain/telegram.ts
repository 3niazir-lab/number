import { normalizeToE164 } from './phone';

export interface TelegramContactPayload {
  phone_number?: string;
  user_id?: number;
  first_name?: string;
  last_name?: string;
}

export interface TelegramMessagePayload {
  message_id?: number;
  text?: string;
  from?: {
    id?: number;
    is_bot?: boolean;
    username?: string;
  };
  chat?: {
    id?: number;
    type?: string;
  };
  contact?: TelegramContactPayload;
}

export interface TelegramUpdatePayload {
  update_id?: number;
  message?: TelegramMessagePayload;
}

export type OwnContactValidationResult =
  | {
      ok: true;
      updateId: number;
      phoneE164: string;
      campaignCode: string | null;
    }
  | {
      ok: false;
      reason:
        | 'invalid_update_id'
        | 'missing_message_or_sender'
        | 'bot_sender_rejected'
        | 'missing_contact'
        | 'not_own_contact'
        | 'invalid_phone_number';
    };

/**
 * Validates that a Telegram Bot API webhook update contains the sender's OWN contact.
 * Performs the user_id check strictly in memory and discards all Telegram profile/user IDs.
 */
export function validateOwnContactUpdate(
  update: TelegramUpdatePayload,
  campaignCodeHint?: string | null
): OwnContactValidationResult {
  if (
    typeof update?.update_id !== 'number' ||
    !Number.isInteger(update.update_id) ||
    update.update_id <= 0
  ) {
    return { ok: false, reason: 'invalid_update_id' };
  }

  const msg = update.message;
  if (!msg || typeof msg.from?.id !== 'number') {
    return { ok: false, reason: 'missing_message_or_sender' };
  }

  if (msg.from.is_bot) {
    return { ok: false, reason: 'bot_sender_rejected' };
  }

  if (!msg.contact || typeof msg.contact.phone_number !== 'string') {
    return { ok: false, reason: 'missing_contact' };
  }

  // Own-contact rule: contact.user_id must match message.from.id in memory
  if (
    typeof msg.contact.user_id !== 'number' ||
    msg.contact.user_id !== msg.from.id
  ) {
    return { ok: false, reason: 'not_own_contact' };
  }

  const normalized = normalizeToE164(msg.contact.phone_number);
  if (!normalized) {
    return { ok: false, reason: 'invalid_phone_number' };
  }

  const code = campaignCodeHint
    ? sanitizeCampaignCode(campaignCodeHint)
    : extractStartCampaignCode(msg.text);

  // Notice: user_id, username, first_name, last_name are intentionally NOT returned.
  return {
    ok: true,
    updateId: update.update_id,
    phoneE164: normalized,
    campaignCode: code,
  };
}

export function sanitizeCampaignCode(raw: string): string | null {
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_-]/g, '');
  if (cleaned.length < 3 || cleaned.length > 48) return null;
  return cleaned;
}

export function extractStartCampaignCode(text?: string): string | null {
  if (!text || typeof text !== 'string') return null;
  const match = text.trim().match(/^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{3,48})/);
  return match ? match[1] : null;
}

export function buildTelegramBotDeepLink(
  botUsername: string,
  campaignCode: string
): string {
  const cleanUser = botUsername.trim().replace(/^@/, '').replace(/[^A-Za-z0-9_]/g, '');
  const cleanCode = sanitizeCampaignCode(campaignCode) ?? '';
  if (!cleanUser) {
    return `https://t.me/your_bot?start=${encodeURIComponent(cleanCode)}`;
  }
  return `https://t.me/${cleanUser}?start=${encodeURIComponent(cleanCode)}`;
}

/**
 * Constant-time comparison for Telegram's X-Telegram-Bot-Api-Secret-Token header.
 */
export function verifyWebhookSecretHeader(
  providedHeader: string | null | undefined,
  expectedSecret: string
): boolean {
  if (!expectedSecret) return false;
  if (!providedHeader || typeof providedHeader !== 'string') return false;
  if (providedHeader.length !== expectedSecret.length) return false;

  let diff = 0;
  for (let i = 0; i < expectedSecret.length; i += 1) {
    diff |= providedHeader.charCodeAt(i) ^ expectedSecret.charCodeAt(i);
  }
  return diff === 0;
}
