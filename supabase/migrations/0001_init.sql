-- Bioglow NativeWatch schema for Supabase Postgres. Safe to run more than once.
-- Dates are ISO-8601 text and on/off flags are 0/1 so the server's SQL stays simple.
-- Sign-in lives in Supabase Auth (auth.users); `profiles` holds our own fields for each person.

CREATE TABLE IF NOT EXISTS profiles (
  id            UUID PRIMARY KEY,               -- same id as auth.users.id
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at    TEXT NOT NULL,
  last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS legal_acceptance (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  version     TEXT NOT NULL,
  accepted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS legal_user ON legal_acceptance (user_id);

CREATE TABLE IF NOT EXISTS api_keys (
  id           TEXT PRIMARY KEY,
  provider     TEXT NOT NULL,
  label        TEXT NOT NULL,
  ciphertext   TEXT NOT NULL,
  iv           TEXT NOT NULL,
  tag          TEXT NOT NULL,
  last4        TEXT NOT NULL,
  active       INTEGER NOT NULL DEFAULT 0,
  created_by   UUID,
  created_at   TEXT NOT NULL,
  last_used_at TEXT,
  use_count    INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS audit (
  id       BIGSERIAL PRIMARY KEY,
  at       TEXT NOT NULL,
  actor_id TEXT,
  actor    TEXT,
  action   TEXT NOT NULL,
  detail   TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS outbox (
  id        BIGSERIAL PRIMARY KEY,
  at        TEXT NOT NULL,
  to_addr   TEXT NOT NULL,
  subject   TEXT NOT NULL,
  body      TEXT NOT NULL,
  delivered INTEGER NOT NULL DEFAULT 0,
  error     TEXT
);

CREATE TABLE IF NOT EXISTS counties (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  state       TEXT NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1,
  list_status TEXT NOT NULL DEFAULT 'verified' CHECK (list_status IN ('verified','starter')),
  eddmaps_url TEXT,
  note        TEXT NOT NULL DEFAULT '',
  sort        INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS invasive_species (
  id              TEXT PRIMARY KEY,
  county_id       TEXT NOT NULL DEFAULT 'lake-il',
  scientific_name TEXT NOT NULL,
  common_name     TEXT NOT NULL,
  tier            INTEGER NOT NULL CHECK (tier IN (1,2,3)),
  details         TEXT NOT NULL,
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  updated_by      TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS species_county_name ON invasive_species (county_id, lower(scientific_name));
CREATE TABLE IF NOT EXISTS native_plants (
  id         TEXT PRIMARY KEY,
  details    TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS scans (
  id              TEXT PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at      TEXT NOT NULL,
  scientific_name TEXT NOT NULL,
  common_name     TEXT NOT NULL,
  family          TEXT,
  score           DOUBLE PRECISION NOT NULL,
  registry_status TEXT NOT NULL CHECK (registry_status IN ('invasive','native','unlisted')),
  species_id      TEXT,
  lat             DOUBLE PRECISION,
  lng             DOUBLE PRECISION,
  location_label  TEXT,
  alternatives    TEXT NOT NULL DEFAULT '[]',
  county_id       TEXT NOT NULL DEFAULT 'lake-il'
);
CREATE INDEX IF NOT EXISTS scans_user ON scans (user_id, created_at);
CREATE INDEX IF NOT EXISTS scans_created ON scans (created_at);

CREATE TABLE IF NOT EXISTS scan_quota (
  day   TEXT NOT NULL,
  key   TEXT NOT NULL,
  kind  TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, key, kind)
);
CREATE TABLE IF NOT EXISTS plantnet_usage (
  day    TEXT PRIMARY KEY,
  guest  INTEGER NOT NULL DEFAULT 0,
  member INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS llm_usage (
  id            BIGSERIAL PRIMARY KEY,
  at            TEXT NOT NULL,
  month         TEXT NOT NULL,
  model         TEXT NOT NULL,
  input_tokens  INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  usd           DOUBLE PRECISION NOT NULL,
  species       TEXT
);
CREATE TABLE IF NOT EXISTS llm_drafts (
  species_key TEXT PRIMARY KEY,
  draft       TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
-- Sponsor-demo sessions: the server ends them after DEMO_SESSION_HOURS even though Supabase keeps refreshing tokens.
CREATE TABLE IF NOT EXISTS demo_sessions (
  session_id TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);

-- Row Level Security on, with no policies: the public Supabase API (anon key) can read and write nothing.
-- Only this server, using the database connection string, touches these tables.
ALTER TABLE profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE legal_acceptance  ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys          ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit             ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox            ENABLE ROW LEVEL SECURITY;
ALTER TABLE counties          ENABLE ROW LEVEL SECURITY;
ALTER TABLE invasive_species  ENABLE ROW LEVEL SECURITY;
ALTER TABLE native_plants     ENABLE ROW LEVEL SECURITY;
ALTER TABLE scans             ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_quota        ENABLE ROW LEVEL SECURITY;
ALTER TABLE plantnet_usage    ENABLE ROW LEVEL SECURITY;
ALTER TABLE llm_usage         ENABLE ROW LEVEL SECURITY;
ALTER TABLE llm_drafts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo_sessions     ENABLE ROW LEVEL SECURITY;
