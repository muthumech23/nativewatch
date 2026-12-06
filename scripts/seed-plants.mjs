#!/usr/bin/env node
// Ad-hoc tool: turn a list of invasive plants into reviewed-later DRAFT entries for a county.
//
//   1. Draft:  node --env-file=.env scripts/seed-plants.mjs draft  plants.txt  cook-il   > cook-draft.json
//   2. Review/edit cook-draft.json (this is the step that matters: a person checks every plant).
//   3. Load:   node --env-file=.env scripts/seed-plants.mjs load   cook-draft.json  cook-il
//
// plants.txt: one plant per line, "Scientific name" or "Scientific name, Common name, tier(1-3)". Lines starting with # are ignored.
// Drafting uses ANTHROPIC_API_KEY (Claude Haiku, a fraction of a cent per plant). Loading uses DATABASE_URL.
// Everything is loaded as Draft (hidden from the public) until an admin approves it in Admin -> Plants.
import { readFileSync } from 'node:fs';

const [, , cmd, file, county] = process.argv;
if (!['draft', 'load'].includes(cmd) || !file || !county) {
  console.error('Usage: seed-plants.mjs draft <plants.txt> <county-id>   |   seed-plants.mjs load <draft.json> <county-id>');
  process.exit(1);
}

if (cmd === 'draft') {
  const { draftSpecies } = await import('../server/llm.js');
  const { db } = await import('../server/db.js');
  const countyRow = await db.prepare('SELECT name, state FROM counties WHERE id = ?').get(county);
  if (!countyRow) throw new Error(`Unknown county id "${county}". Known: lake-il, cook-il (or add one in Admin -> County).`);
  const lines = readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const out = [];
  for (const line of lines) {
    const [scientificName, commonName = '', tier = '2'] = line.split(',').map((x) => x.trim());
    try {
      const { draft } = await draftSpecies({ scientificName, commonName, county: `${countyRow.name}, ${countyRow.state}` });
      out.push({ scientificName, commonName: commonName || scientificName, tier: Number(tier) || 2, ...draft, contentStatus: 'draft' });
      console.error(`drafted ${scientificName}`);
    } catch (e) {
      console.error(`SKIPPED ${scientificName}: ${e.message}`);
    }
  }
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

const { db, newId, now, audit } = await import('../server/db.js');
const { parseSpeciesInput, slugify, DEFAULT_COUNTY } = await import('../server/registry.js');
const entries = JSON.parse(readFileSync(file, 'utf8'));
let added = 0;
for (const raw of entries) {
  const parsed = await parseSpeciesInput({ ...raw, contentStatus: raw.contentStatus === 'approved' ? 'approved' : 'draft' });
  if (parsed.error) {
    console.error(`SKIPPED ${raw.scientificName}: ${parsed.error}`);
    continue;
  }
  const { entry } = parsed;
  const dupe = await db.prepare('SELECT 1 FROM invasive_species WHERE county_id = ? AND lower(scientific_name) = lower(?)').get(county, entry.scientificName);
  if (dupe) {
    console.error(`exists, left alone: ${entry.scientificName}`);
    continue;
  }
  let id = slugify(entry.scientificName) || newId();
  if (county !== DEFAULT_COUNTY) id = `${county}-${id}`;
  if (await db.prepare('SELECT 1 FROM invasive_species WHERE id = ?').get(id)) id = `${id}-${newId().slice(0, 6)}`;
  const t = now();
  await db
    .prepare('INSERT INTO invasive_species (id, county_id, scientific_name, common_name, tier, details, active, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,1,?,?,?)')
    .run(id, county, entry.scientificName, entry.commonName, entry.tier, JSON.stringify(entry), t, t, 'seed script');
  added++;
}
await audit(null, 'species.seed_load', `${added} plants into ${county} from ${file}`);
console.log(`Loaded ${added} of ${entries.length} as ${county}. Open Admin -> Plants to review and approve them.`);
process.exit(0);
