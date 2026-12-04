-- Cloudflare D1 Initial Schema Migration
-- Consent-Based Telegram Customer Verification (D1-only architecture)

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'collecting', 'completed', 'cancelled')),
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS phone_records (
  id TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL UNIQUE,
  campaign_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('telegram_confirmed', 'not_verified')),
  consent_at TEXT,
  source TEXT NOT NULL CHECK (source IN ('telegram_contact_share', 'range_builder', 'excel_import')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_phone_records_campaign_status
  ON phone_records (campaign_id, status);

CREATE INDEX IF NOT EXISTS idx_phone_records_status_created
  ON phone_records (status, created_at DESC);

CREATE TABLE IF NOT EXISTS webhook_updates (
  update_id INTEGER PRIMARY KEY,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS export_jobs (
  id TEXT PRIMARY KEY,
  campaign_id TEXT,
  format TEXT NOT NULL CHECK (format IN ('xlsx', 'csv', 'txt', 'report_csv')),
  record_count INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'expired')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
