import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';

export const db = new DatabaseSync(config.dbFile);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('owner','admin','member')),
  status        TEXT NOT NULL CHECK (status IN ('invited','active','disabled')),
  password_hash TEXT,
  created_at    TEXT NOT NULL,
  last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS applications (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  email        TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT '',
  reason       TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  created_at   TEXT NOT NULL,
  decided_at   TEXT,
  decided_by   TEXT,
  ip           TEXT
);
CREATE TABLE IF NOT EXISTS tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  id           TEXT PRIMARY KEY,
  provider     TEXT NOT NULL,
  label        TEXT NOT NULL,
  ciphertext   TEXT NOT NULL,
  iv           TEXT NOT NULL,
  tag          TEXT NOT NULL,
  last4        TEXT NOT NULL,
  active       INTEGER NOT NULL DEFAULT 0,
  created_by   TEXT,
  created_at   TEXT NOT NULL,
  last_used_at TEXT,
  use_count    INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS audit (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  at       TEXT NOT NULL,
  actor_id TEXT,
  actor    TEXT,
  action   TEXT NOT NULL,
  detail   TEXT NOT NULL DEFAULT ''
);
-- Live Pl@ntNet scans by signed-in people, checked on the server against the invasive list.
CREATE TABLE IF NOT EXISTS scans (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at      TEXT NOT NULL,
  scientific_name TEXT NOT NULL,
  common_name     TEXT NOT NULL,
  family          TEXT,
  score           REAL NOT NULL,
  registry_status TEXT NOT NULL CHECK (registry_status IN ('invasive','native','unlisted')),
  species_id      TEXT,
  lat             REAL,
  lng             REAL,
  location_label  TEXT,
  alternatives    TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS scans_user ON scans (user_id, created_at);
CREATE INDEX IF NOT EXISTS scans_created ON scans (created_at);
-- Which version of the Terms of Use / Privacy Policy each person accepted, and when.
CREATE TABLE IF NOT EXISTS legal_acceptance (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version     TEXT NOT NULL,
  accepted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS legal_user ON legal_acceptance (user_id);
-- Google / Apple identities linked to an account (provider + the provider's id for the person).
CREATE TABLE IF NOT EXISTS auth_identities (
  provider   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE TABLE IF NOT EXISTS outbox (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  to_addr   TEXT NOT NULL,
  subject   TEXT NOT NULL,
  body      TEXT NOT NULL,
  delivered INTEGER NOT NULL DEFAULT 0,
  error     TEXT
);
`);

// Databases created before self-service accounts have a users.role CHECK that does not allow 'member'.
// SQLite cannot alter a CHECK constraint, so rebuild the table once (the standard create/copy/drop/rename steps).
function migrateUsersRole() {
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get()?.sql ?? '';
  if (!sql || sql.includes("'member'")) return;
  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec('BEGIN');
    db.exec(`
      CREATE TABLE users_new (
        id            TEXT PRIMARY KEY,
        email         TEXT NOT NULL UNIQUE,
        name          TEXT NOT NULL,
        role          TEXT NOT NULL CHECK (role IN ('owner','admin','member')),
        status        TEXT NOT NULL CHECK (status IN ('invited','active','disabled')),
        password_hash TEXT,
        created_at    TEXT NOT NULL,
        last_login_at TEXT
      );
      INSERT INTO users_new SELECT * FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}
migrateUsersRole();

// Scans remember which county's list they were checked against.
if (!db.prepare('PRAGMA table_info(scans)').all().some((c) => c.name === 'county_id')) {
  db.exec("ALTER TABLE scans ADD COLUMN county_id TEXT NOT NULL DEFAULT 'lake-il'");
}

export const now = () => new Date().toISOString();
export const newId = () => randomUUID();

export function audit(actor, action, detail = '') {
  db.prepare('INSERT INTO audit (at, actor_id, actor, action, detail) VALUES (?,?,?,?,?)').run(
    now(),
    actor?.id ?? null,
    actor?.email ?? 'system',
    action,
    detail,
  );
}
