// Supabase Postgres, reached over DATABASE_URL (the "connection string" in Supabase → Settings → Database).
// The rest of the server was written against a small `db.prepare(sql).get/all/run` API; this keeps that shape but
// everything is async now, so call sites `await` it. `?` placeholders are turned into Postgres `$1, $2 …`.
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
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
  // COUNT(*) and friends come back as bigint; the app wants plain numbers.
  types: { bigint: { to: 20, from: [20], parse: Number, serialize: String } },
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

// Create the tables if they are missing (the same file you can run in the Supabase SQL editor).
await sql.unsafe(readFileSync(new URL('../supabase/migrations/0001_init.sql', import.meta.url), 'utf8'));

export const now = () => new Date().toISOString();
export const newId = () => randomUUID();

export async function audit(actor, action, detail = '') {
  await db
    .prepare('INSERT INTO audit (at, actor_id, actor, action, detail) VALUES (?,?,?,?,?)')
    .run(now(), actor?.id ?? null, actor?.email ?? 'system', action, detail);
}
