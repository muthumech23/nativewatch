import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import { readFileSync } from 'node:fs';
import { startPostgres } from './helpers.js';

// Removal steps are read by families and students: none may tell the reader to apply herbicide themselves.
const DIY_HERBICIDE = /(treat|apply|spray).{0,60}herbicide|herbicide such as|triclopyr|glyphosate/i;

test('the bundled invasive list has no do-it-yourself herbicide steps', () => {
  const seed = JSON.parse(readFileSync(new URL('../shared/lake-county-registry.json', import.meta.url), 'utf8'));
  const bad = seed.invasives.flatMap((e) => (e.eradication ?? []).filter((s) => DIY_HERBICIDE.test(s) && !/licensed|preserve district/i.test(s)).map((s) => `${e.id}: ${s}`));
  assert.deepEqual(bad, []);
});

let pg;
before(async () => {
  pg = await startPostgres();
});
after(() => pg?.stop());

test('migration 0004 rewrites the old herbicide steps in an existing database, and leaves edited steps alone', async () => {
  const sql = postgres(pg.url, { onnotice: () => {} });
  try {
    for (const f of ['0001_init.sql', '0002_typed_dates_and_json.sql']) await sql.unsafe(readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8'));
    const old = 'Cut large shrubs at the base and treat the stump immediately with a labeled herbicide.';
    const row = (id, steps) =>
      sql`INSERT INTO invasive_species (id, county_id, scientific_name, common_name, tier, details, created_at, updated_at)
          VALUES (${id}, 'lake-il', ${id}, ${id}, 1, ${sql.json({ eradication: steps })}, now(), now())`;
    await row('original', ['Pull seedlings.', old, 'Bag the berries.']);
    await row('edited', ['Pull seedlings.', 'An admin rewrote this step.']);
    await sql.unsafe(readFileSync(new URL('../supabase/migrations/0004_no_diy_herbicide_steps.sql', import.meta.url), 'utf8'));
    const got = Object.fromEntries((await sql`SELECT id, details->'eradication' AS e, updated_by FROM invasive_species`).map((r) => [r.id, r]));
    assert.equal(got.original.e.length, 3);
    assert.equal(got.original.e[0], 'Pull seedlings.');
    assert.match(got.original.e[1], /licensed professional/);
    assert.doesNotMatch(got.original.e[1], /herbicide/);
    assert.equal(got.original.updated_by, 'content safety update');
    assert.deepEqual(got.edited.e, ['Pull seedlings.', 'An admin rewrote this step.']);
    assert.equal(got.edited.updated_by, null);
  } finally {
    await sql.end();
  }
});
