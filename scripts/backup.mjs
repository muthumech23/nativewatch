// Backup: writes every table to one dated JSON file. Run weekly (see docs/DEPLOYMENT.md).
//   DATABASE_URL=... node scripts/backup.mjs [outDir]
// The file contains emails and scan locations: keep it somewhere private, never in the repo.
import postgres from 'postgres';
import { mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL (the same one the server uses).');
  process.exit(1);
}
const outDir = path.resolve(process.argv[2] || 'backups');
mkdirSync(outDir, { recursive: true });

const sql = postgres(url, { prepare: false, max: 1 });
try {
  const tables = await sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`;
  const dump = { takenAt: new Date().toISOString(), tables: {} };
  for (const { table_name: t } of tables) {
    dump.tables[t] = await sql.unsafe(`SELECT * FROM "${t.replace(/"/g, '')}"`);
    console.log(`${t}: ${dump.tables[t].length} rows`);
  }
  const file = path.join(outDir, `nativewatch-${dump.takenAt.slice(0, 10)}.json`);
  writeFileSync(file, JSON.stringify(dump));
  chmodSync(file, 0o600);
  console.log('Saved', file);
} finally {
  await sql.end();
}
