// Supabase Postgres, reached over DATABASE_URL (the "connection string" in Supabase → Settings → Database).
// The rest of the server was written against a small `db.prepare(sql).get/all/run` API; this keeps that shape but
// everything is async now, so call sites `await` it. `?` placeholders are turned into Postgres `$1, $2 …`.
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { config } from './config.js';

if (!config.databaseUrl) {
  console.error('[config] DATABASE_URL is not set. Put your Supabase connection string in .env (see docs/SUPABASE_PLAN.md).');
  process.exit(1);
}

export const sql = postgres(config.databaseUrl, {
  max: 8,
  prepare: false, // required by Supabase's transaction pooler
  idle_timeout: 20,
  onnotice: () => {},
  connection: { TimeZone: 'UTC' },
  // The server works with plain values: numbers, ISO-8601 timestamp strings ("2026-12-08T10:00:00.000Z"), "YYYY-MM-DD"
  // days and JSON as text (callers JSON.parse it). The columns themselves are proper timestamptz / date / jsonb types.
  types: {
    bigint: { to: 20, from: [20], parse: Number, serialize: String },
    timestamptzIso: { to: 1184, from: [1184], parse: (x) => new Date(x).toISOString(), serialize: (x) => (x instanceof Date ? x.toISOString() : String(x)) },
    dayText: { to: 1082, from: [1082], parse: (x) => x, serialize: String },
    jsonText: { to: 3802, from: [114, 3802], parse: (x) => x, serialize: (x) => (typeof x === 'string' ? x : JSON.stringify(x)) },
  },
});

const toPg = (q) => {
  let i = 0;
  return q.replace(/\?/g, () => `$${++i}`);
};

/** Run several statements in one transaction: `await db.tx(async (t) => { await t.prepare(...).run(...) })`. */
function wrap(runner) {
  return {
    prepare(q) {
      const text = toPg(q);
      return {
        get: async (...a) => (await runner.unsafe(text, a))[0],
        all: async (...a) => [...(await runner.unsafe(text, a))],
        run: async (...a) => {
          const r = await runner.unsafe(text, a);
          return { changes: r.count };
        },
      };
    },
    exec: (q) => runner.unsafe(q),
  };
}

export const db = {
  ...wrap(sql),
  tx: (fn) => sql.begin((t) => fn(wrap(t))),
};

/**
 * Schema migrations: every supabase/migrations/NNNN_name.sql runs once, in order, and is recorded in schema_migrations.
 * All pending files run in one transaction under an advisory lock, so two servers starting together can't both apply
 * them, and a failing file leaves the database as it was (the server then refuses to start).
 * To change the schema, add the next numbered file. Never edit a file that has already been deployed.
 */
async function migrate() {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const files = readdirSync(dir).filter((f) => /^\d{4}_[\w-]+\.sql$/.test(f)).sort();
  await sql.begin(async (t) => {
    await t.unsafe('SELECT pg_advisory_xact_lock(7262096)');
    await t.unsafe('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
    await t.unsafe('ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY');
    const done = new Set((await t.unsafe('SELECT version FROM schema_migrations')).map((r) => r.version));
    for (const f of files) {
      if (done.has(f)) continue;
      await t.unsafe(readFileSync(new URL(f, dir), 'utf8'));
      await t.unsafe('INSERT INTO schema_migrations (version) VALUES ($1)', [f]);
      console.log(`[db] applied migration ${f}`);
    }
  });
}
await migrate();

export const now = () => new Date().toISOString();
export const newId = () => randomUUID();

export async function audit(actor, action, detail = '') {
  await db
    .prepare('INSERT INTO audit (at, actor_id, actor, action, detail) VALUES (?,?,?,?,?)')
    .run(now(), actor?.id ?? null, actor?.email ?? 'system', action, detail);
}
