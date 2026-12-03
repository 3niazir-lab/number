-- Cloudflare D1 Initial Schema for Consent-Based Telegram Opt-in Number Manager
-- Zero Telegram user IDs, usernames, names, or profile photos are stored.

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'collecting' CHECK (status IN ('draft', 'collecting', 'paused', 'completed', 'cancelled')),
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);
CREATE INDEX IF NOT EXISTS idx_campaigns_created ON campaigns(created_at DESC);

CREATE TABLE IF NOT EXISTS verified_numbers (
  id TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL UNIQUE,
  campaign_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_verified' CHECK (status IN ('telegram_confirmed', 'not_verified')),
  consent_at TEXT,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_verified_numbers_campaign ON verified_numbers(campaign_id);
CREATE INDEX IF NOT EXISTS idx_verified_numbers_status ON verified_numbers(status);
CREATE INDEX IF NOT EXISTS idx_verified_numbers_campaign_status ON verified_numbers(campaign_id, status);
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

CREATE INDEX IF NOT EXISTS idx_export_jobs_created ON export_jobs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_export_jobs_expires ON export_jobs(expires_at);

CREATE TABLE IF NOT EXISTS export_artifacts (
  export_id TEXT PRIMARY KEY,
  content_base64 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (export_id) REFERENCES export_jobs(id) ON DELETE CASCADE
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

CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);

INSERT INTO app_settings (key, value) VALUES ('retention_days', '90')
  ON CONFLICT(key) DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('notify_on_complete', 'true')
  ON CONFLICT(key) DO NOTHING;
