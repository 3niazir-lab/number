-- Cloudflare D1 Initial Schema for Consent-Based Telegram Opt-in Number Manager
-- Zero Telegram user IDs, usernames, names, or profile photos are stored.

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'collecting',
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS verified_numbers (
  id TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL UNIQUE,
  campaign_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_verified',
  consent_at TEXT,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_verified_numbers_campaign ON verified_numbers(campaign_id);
CREATE INDEX IF NOT EXISTS idx_verified_numbers_status ON verified_numbers(status);
CREATE INDEX IF NOT EXISTS idx_verified_numbers_created ON verified_numbers(created_at DESC);

CREATE TABLE IF NOT EXISTS webhook_updates (
  update_id INTEGER PRIMARY KEY,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS export_jobs (
  id TEXT PRIMARY KEY,
  campaign_id TEXT,
  format TEXT NOT NULL,
  status TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  r2_object_key TEXT,
  download_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS export_artifacts (
  export_id TEXT PRIMARY KEY,
  content_base64 TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

INSERT INTO app_settings (key, value) VALUES ('retention_days', '90')
  ON CONFLICT(key) DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('notify_on_complete', 'true')
  ON CONFLICT(key) DO NOTHING;
