// Lake County invasive plant list — stored in SQLite, managed by admins, served to the app at /api/registry.
import { readFileSync } from 'node:fs';
import { db, now } from './db.js';

const seed = JSON.parse(readFileSync(new URL('../shared/lake-county-registry.json', import.meta.url), 'utf8'));

/** Native plant ids an invasive entry may list as replacements. */
export const NATIVE_IDS = new Set(Object.keys(seed.natives));

db.exec(`
CREATE TABLE IF NOT EXISTS invasive_species (
  id              TEXT PRIMARY KEY,
  scientific_name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  common_name     TEXT NOT NULL,
  tier            INTEGER NOT NULL CHECK (tier IN (1,2,3)),
  details         TEXT NOT NULL,
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  updated_by      TEXT
);
`);

/** First start: fill the table from the bundled list so the app has the same species as before. */
if (db.prepare('SELECT COUNT(*) AS n FROM invasive_species').get().n === 0) {
  const insert = db.prepare(
    'INSERT INTO invasive_species (id, scientific_name, common_name, tier, details, active, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,1,?,?,?)',
  );
  const t = now();
  for (const e of seed.invasives) insert.run(e.id, e.scientificName, e.commonName, e.tier, JSON.stringify(e), t, t, 'seed');
  console.log(`[registry] seeded ${seed.invasives.length} invasive species from shared/lake-county-registry.json`);
}

/** Row → the InvasiveEntry shape the app uses (src/types.ts), plus admin fields. */
export function rowToEntry(row) {
  const d = JSON.parse(row.details);
  return {
    ...d,
    id: row.id,
    scientificName: row.scientific_name,
    commonName: row.common_name,
    tier: row.tier,
    active: Boolean(row.active),
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

export function listSpecies({ includeInactive = false } = {}) {
  const rows = db
    .prepare(`SELECT * FROM invasive_species ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY tier, common_name`)
    .all();
  return rows.map(rowToEntry);
}

/** Changes whenever an admin edits the list. */
export function registryRevision() {
  const at = db.prepare('SELECT MAX(updated_at) AS at FROM invasive_species').get().at;
  return at ? at.slice(0, 10) : 'empty';
}

/** Lowercase genus + species, no authors or infraspecific ranks. Same rule as normalizeBinomial in the app. */
export function normalizeBinomial(name = '') {
  return String(name)
    .toLowerCase()
    .replace(/[×x]\s/g, '')
    .replace(/subsp\..*|var\..*|ssp\..*/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join(' ');
}

/** Check a Pl@ntNet name against the active list. Returns the matching species or null. */
export function matchInvasive(scientificName) {
  const key = normalizeBinomial(scientificName);
  if (!key) return null;
  return (
    listSpecies().find(
      (e) => normalizeBinomial(e.scientificName) === key || (e.synonyms ?? []).some((s) => normalizeBinomial(s) === key),
    ) ?? null
  );
}

export function matchNative(scientificName) {
  const key = normalizeBinomial(scientificName);
  return Object.values(seed.natives).find((n) => normalizeBinomial(n.scientificName) === key) ?? null;
}

// ---------------------------------------------------------------------------
// Admin input
// ---------------------------------------------------------------------------
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const lines = (v, maxItems, maxLen) =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : [])
    .map((s) => str(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);

export const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);

/** Validate an admin's species form. Returns { entry } or { error }. */
export function parseSpeciesInput(body = {}) {
  const scientificName = str(body.scientificName, 120);
  const commonName = str(body.commonName, 120);
  const tier = Number(body.tier);
  if (!/^[A-Za-z×-]+ [a-z×-]+/.test(scientificName)) return { error: 'Enter the scientific name as Genus species (e.g. Rhamnus cathartica).' };
  if (!commonName) return { error: 'Enter a common name.' };
  if (![1, 2, 3].includes(tier)) return { error: 'Choose tier 1, 2 or 3.' };
  const replacements = lines(body.replacements, 6, 80).filter((id) => NATIVE_IDS.has(id));
  const entry = {
    scientificName,
    commonName,
    tier,
    synonyms: lines(body.synonyms, 10, 120),
    family: str(body.family, 80),
    habitat: str(body.habitat, 400),
    origin: str(body.origin, 200),
    introduced: str(body.introduced, 400),
    identification: str(body.identification, 1000),
    bestTiming: str(body.bestTiming, 400),
    impact: lines(body.impact, 10, 400),
    eradication: lines(body.eradication, 12, 500),
    disposal: str(body.disposal, 1000),
    safety: str(body.safety, 600) || undefined,
    replacements,
  };
  return { entry, active: body.active !== false };
}
