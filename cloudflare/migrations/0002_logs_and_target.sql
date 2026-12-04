-- Migration 0002: Add persistent error_logs table and optional campaign target_count

ALTER TABLE campaigns ADD COLUMN target_count INTEGER;

CREATE TABLE IF NOT EXISTS error_logs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'error' CHECK (level IN ('error', 'warn')),
  route TEXT,
  status_code INTEGER,
  message TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_error_logs_level ON error_logs(level);
CREATE INDEX IF NOT EXISTS idx_error_logs_source ON error_logs(source);
