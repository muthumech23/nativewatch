// Lake County invasive plant list — stored in SQLite, managed by admins, served to the app at /api/registry.
import { readFileSync } from 'node:fs';
import { db, now } from './db.js';

const seed = JSON.parse(readFileSync(new URL('../shared/lake-county-registry.json', import.meta.url), 'utf8'));


const extras = JSON.parse(readFileSync(new URL('../shared/seed-extras.json', import.meta.url), 'utf8'));

db.exec(`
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
CREATE TABLE IF NOT EXISTS native_plants (
  id         TEXT PRIMARY KEY,
  details    TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
`);

/** Counties served. Lake County's list is the original, reviewed one; Cook starts from the same Illinois-wide species. */
if (db.prepare('SELECT COUNT(*) AS n FROM counties').get().n === 0) {
  const ins = db.prepare('INSERT INTO counties (id, name, state, active, list_status, note, sort) VALUES (?,?,?,?,?,?,?)');
  ins.run('lake-il', 'Lake County', 'IL', 1, 'verified', '', 1);
  ins.run('cook-il', 'Cook County', 'IL', 1, 'starter', 'Starter list copied from the Lake County list (most species are Illinois-wide). Cook County admins should review it against the Cook County / Forest Preserves of Cook County lists.', 2);
}

// Species belong to a county. Older databases have one global list: rebuild the table once with county_id.
function migrateSpeciesCounty() {
  const cols = db.prepare('PRAGMA table_info(invasive_species)').all().map((c) => c.name);
  if (cols.length && !cols.includes('county_id')) {
    db.exec('PRAGMA foreign_keys = OFF; BEGIN;');
    try {
      db.exec(`
        ALTER TABLE invasive_species RENAME TO invasive_species_old;
        CREATE TABLE invasive_species (
          id TEXT PRIMARY KEY, county_id TEXT NOT NULL DEFAULT 'lake-il',
          scientific_name TEXT NOT NULL COLLATE NOCASE, common_name TEXT NOT NULL,
          tier INTEGER NOT NULL CHECK (tier IN (1,2,3)), details TEXT NOT NULL,
          active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT
        );
        INSERT INTO invasive_species (id, county_id, scientific_name, common_name, tier, details, active, created_at, updated_at, updated_by)
          SELECT id, 'lake-il', scientific_name, common_name, tier, details, active, created_at, updated_at, updated_by FROM invasive_species_old;
        DROP TABLE invasive_species_old;
      `);
      db.exec('COMMIT;');
    } catch (e) {
      db.exec('ROLLBACK;');
      throw e;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
}
db.exec(`CREATE TABLE IF NOT EXISTS invasive_species (
  id TEXT PRIMARY KEY, county_id TEXT NOT NULL DEFAULT 'lake-il',
  scientific_name TEXT NOT NULL COLLATE NOCASE, common_name TEXT NOT NULL,
  tier INTEGER NOT NULL CHECK (tier IN (1,2,3)), details TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT
);`);
migrateSpeciesCounty();
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS species_county_name ON invasive_species (county_id, scientific_name COLLATE NOCASE)');

/** Seed entry plus the extra learning fields (spread, pros/cons, biodiversity). */
const seedEntry = (e) => ({ ...e, ...(extras.invasives[e.id] ?? {}), contentStatus: 'approved' });
const seedNative = (n) => ({ ...n, maintenance: extras.natives[n.id] ?? '' });

/** First start: fill the tables from the bundled lists. */
{
  const t = now();
  const insert = db.prepare(
    'INSERT OR IGNORE INTO invasive_species (id, county_id, scientific_name, common_name, tier, details, active, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,1,?,?,?)',
  );
  const have = (county) => db.prepare('SELECT COUNT(*) AS n FROM invasive_species WHERE county_id = ?').get(county).n;
  if (have('lake-il') === 0) {
    for (const e of seed.invasives) insert.run(e.id, 'lake-il', e.scientificName, e.commonName, e.tier, JSON.stringify(seedEntry(e)), t, t, 'seed');
    console.log(`[registry] seeded ${seed.invasives.length} invasive species for lake-il`);
  }
  if (have('cook-il') === 0) {
    for (const e of seed.invasives) insert.run(`cook-il-${e.id}`, 'cook-il', e.scientificName, e.commonName, e.tier, JSON.stringify(seedEntry(e)), t, t, 'seed (starter)');
    console.log('[registry] seeded starter list for cook-il');
  }
  if (db.prepare('SELECT COUNT(*) AS n FROM native_plants').get().n === 0) {
    const ni = db.prepare('INSERT INTO native_plants (id, details, active, updated_at, updated_by) VALUES (?,?,1,?,?)');
    for (const n of Object.values(seed.natives)) ni.run(n.id, JSON.stringify(seedNative(n)), t, 'seed');
  }
  // Existing databases: fill the new learning fields on seeded Lake rows that were created before they existed.
  const old = db.prepare("SELECT id, details FROM invasive_species WHERE updated_by = 'seed'").all();
  for (const r of old) {
    const d = JSON.parse(r.details);
    const base = r.id.replace(/^cook-il-/, '');
    if (d.spread === undefined && extras.invasives[base]) {
      db.prepare('UPDATE invasive_species SET details = ? WHERE id = ?').run(JSON.stringify({ ...d, ...extras.invasives[base], contentStatus: 'approved' }), r.id);
    }
  }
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

export const DEFAULT_COUNTY = 'lake-il';

export function listCounties({ includeInactive = false } = {}) {
  return db
    .prepare(`SELECT * FROM counties ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort, name`)
    .all()
    .map((c) => ({ id: c.id, name: c.name, state: c.state, active: Boolean(c.active), listStatus: c.list_status, eddmapsUrl: c.eddmaps_url, note: c.note }));
}

/** A valid active county id, falling back to the default. */
export function resolveCounty(id) {
  const c = typeof id === 'string' ? db.prepare('SELECT id FROM counties WHERE id = ? AND active = 1').get(id) : null;
  return c ? c.id : DEFAULT_COUNTY;
}

export function listSpecies({ county = DEFAULT_COUNTY, includeInactive = false } = {}) {
  const rows = db
    .prepare(`SELECT * FROM invasive_species WHERE county_id = ? ${includeInactive ? '' : 'AND active = 1'} ORDER BY tier, common_name`)
    .all(county);
  const all = rows.map(rowToEntry);
  // Drafts (for example AI-drafted text) stay hidden from the public until an admin approves them.
  return includeInactive ? all : all.filter((e) => e.contentStatus !== 'draft');
}

/** Changes whenever an admin edits a list. */
export function registryRevision(county = DEFAULT_COUNTY) {
  const at = db
    .prepare('SELECT MAX(m) AS at FROM (SELECT MAX(updated_at) AS m FROM invasive_species WHERE county_id = ? UNION ALL SELECT MAX(updated_at) FROM native_plants)')
    .get(county).at;
  return at ? at.slice(0, 10) : 'empty';
}

// ---- Native plants (admin-editable) --------------------------------------
export function nativeRowToEntry(row) {
  return { ...JSON.parse(row.details), id: row.id, active: Boolean(row.active), updatedAt: row.updated_at };
}
export function listNatives({ includeInactive = false } = {}) {
  return db
    .prepare(`SELECT * FROM native_plants ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY json_extract(details, '$.commonName')`)
    .all()
    .map(nativeRowToEntry);
}
export const nativeIds = () => new Set(db.prepare('SELECT id FROM native_plants').all().map((r) => r.id));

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

/** Check a Pl@ntNet name against a county's active list. Returns the matching species or null. */
export function matchInvasive(scientificName, county = DEFAULT_COUNTY) {
  const key = normalizeBinomial(scientificName);
  if (!key) return null;
  return (
    listSpecies({ county }).find(
      (e) => normalizeBinomial(e.scientificName) === key || (e.synonyms ?? []).some((s) => normalizeBinomial(s) === key),
    ) ?? null
  );
}

export function matchNative(scientificName) {
  const key = normalizeBinomial(scientificName);
  return listNatives().find((n) => normalizeBinomial(n.scientificName) === key) ?? null;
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
  const known = nativeIds();
  const replacements = lines(body.replacements, 6, 80).filter((id) => known.has(id));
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
    spread: str(body.spread, 600),
    pros: lines(body.pros, 8, 300),
    cons: lines(body.cons, 10, 400),
    biodiversity: str(body.biodiversity, 800),
    sources: lines(body.sources, 8, 200),
    contentStatus: body.contentStatus === 'draft' ? 'draft' : 'approved',
    replacements,
  };
  return { entry, active: body.active !== false };
}

/** Validate an admin's native plant form. Returns { entry } or { error }. */
export function parseNativeInput(body = {}) {
  const scientificName = str(body.scientificName, 120);
  const commonName = str(body.commonName, 120);
  if (!/^[A-Za-z×-]+ [a-z×-]+/.test(scientificName)) return { error: 'Enter the scientific name as Genus species.' };
  if (!commonName) return { error: 'Enter a common name.' };
  return {
    entry: {
      scientificName,
      commonName,
      form: str(body.form, 40) || 'Perennial',
      sun: str(body.sun, 60),
      soil: str(body.soil, 80),
      benefits: str(body.benefits, 500),
      maintenance: str(body.maintenance, 600),
    },
    active: body.active !== false,
  };
}
