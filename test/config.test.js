import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const run = (env) =>
  spawnSync(process.execPath, ['--input-type=module', '-e', "import('./server/config.js')"], {
    env: { PATH: process.env.PATH, DATA_DIR: mkdtempSync(path.join(tmpdir(), 'nw-')), ...env },
    encoding: 'utf8',
  });

const SUPABASE = { DATABASE_URL: 'postgres://x', SUPABASE_URL: 'https://x.example', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's' };

test('production refuses to start without OWNER_EMAIL', () => {
  const r = run({ NODE_ENV: 'production', KEY_ENCRYPTION_SECRET: 'x'.repeat(32), ...SUPABASE });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /OWNER_EMAIL must be set/);
});

test('production starts with OWNER_EMAIL and a secret', () => {
  const r = run({ NODE_ENV: 'production', KEY_ENCRYPTION_SECRET: 'x'.repeat(32), OWNER_EMAIL: 'a@b.example', ...SUPABASE });
  assert.equal(r.status, 0, r.stderr);
});
