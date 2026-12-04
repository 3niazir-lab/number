import { normalizeToE164, maskPhoneE164 } from './phone';

export interface TelegramContactPayload {
  phone_number: string;
  first_name?: string;
  last_name?: string;
  user_id?: number;
  vcard?: string;
}

export interface TelegramUpdatePayload {
  update_id: number;
  message?: {
    message_id?: number;
    date?: number;
    text?: string;
    from?: {
      id: number;
      is_bot?: boolean;
      first_name?: string;
      username?: string;
    };
    chat?: {
      id: number;
      type?: string;
    };
    contact?: TelegramContactPayload;
  };
}

export interface OwnContactValidationResult {
  valid: boolean;
  reason?:
    | 'missing_message'
    | 'missing_contact'
    | 'missing_sender'
    | 'not_own_contact'
    | 'invalid_phone'
    | 'start_command';
  phoneE164?: string;
  campaignCode?: string | null;
  updateId?: number;
}

/**
 * Validates a Telegram Bot API webhook update strictly according to consent rules:
 * - Only accepts contact shares when `message.contact.user_id === message.from.id`
 * - Extracts only normalized E.164 phone number and optional campaign code
 * - Never returns or persists Telegram user ID, username, display name, or profile details
 */
export function validateTelegramWebhookUpdate(
  update: TelegramUpdatePayload
): OwnContactValidationResult {
  if (!update || typeof update.update_id !== 'number' || !Number.isInteger(update.update_id)) {
    return { valid: false, reason: 'missing_message' };
  }

  const msg = update.message;
  if (!msg) {
    return { valid: false, reason: 'missing_message', updateId: update.update_id };
  }

  // Handle /start <campaign_code> separately (bot asks user to press Share My Phone Number)
  if (typeof msg.text === 'string' && msg.text.trim().startsWith('/start')) {
    const parts = msg.text.trim().split(/\s+/);
    const campaignCode = parts.length > 1 ? parts[1].replace(/[^A-Za-z0-9_-]/g, '') : null;
    return {
      valid: false,
      reason: 'start_command',
      campaignCode: campaignCode || null,
      updateId: update.update_id,
    };
  }

  if (!msg.contact) {
    return { valid: false, reason: 'missing_contact', updateId: update.update_id };
  }

  if (!msg.from || typeof msg.from.id !== 'number') {
    return { valid: false, reason: 'missing_sender', updateId: update.update_id };
  }

  // In-memory verification that the shared contact belongs to the sender themselves.
  // Neither ID is returned or persisted.
  if (typeof msg.contact.user_id !== 'number' || msg.contact.user_id !== msg.from.id) {
    return { valid: false, reason: 'not_own_contact', updateId: update.update_id };
  }

  const phoneE164 = normalizeToE164(msg.contact.phone_number);
  if (!phoneE164) {
    return { valid: false, reason: 'invalid_phone', updateId: update.update_id };
  }

  return {
    valid: true,
    phoneE164,
    updateId: update.update_id,
  };
}

/**
 * Redacts phone numbers for structured logging so full numbers are never logged.
 */
export function redactPhoneForLog(phone: string): string {
  return maskPhoneE164(phone);
}

/**
 * Builds the official Telegram Bot API ReplyKeyboardMarkup requesting user's own contact.
 */
export function buildRequestContactReplyMarkup(buttonText = 'اشتراک‌گذاری شماره تلفن من') {
  return {
    keyboard: [
      [
        {
          text: buttonText,
          request_contact: true,
        },
      ],
    ],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
}
