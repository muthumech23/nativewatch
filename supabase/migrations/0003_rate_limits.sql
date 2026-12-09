-- Request rate limits (scans per minute, contact messages per hour, demo PIN attempts …), shared by every server
-- instance and kept across restarts. One row per limiter and caller; the key holds a hash, never a raw IP address.
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  count        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_window ON rate_limits (window_start);
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
