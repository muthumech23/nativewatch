// Copies the settings from your local .env to the Render web service, then redeploys it.
// Secrets stay out of git: they go from .env on this Mac straight to Render's API.
//
//   npm run render:env              copy changed values and redeploy
//   npm run render:env -- --dry-run show what would change, change nothing
//   npm run render:env -- --demo-on turn the sponsor demo PIN on (any other run turns it off)
//
// Needs RENDER_API_KEY in .env (Render > Account Settings > API Keys).
// Values are never printed, only names.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { randomBytes } from 'node:crypto';

const args = new Set(process.argv.slice(2));
const DRY = args.has('--dry-run');
const DEMO_ON = args.has('--demo-on');

const local = parseEnv(readFileSync('.env', 'utf8'));
const API_KEY = (local.RENDER_API_KEY || process.env.RENDER_API_KEY || '').trim();
const SERVICE_NAME = (local.RENDER_SERVICE_NAME || 'nativewatch').trim();
if (!API_KEY) {
  console.error('Add RENDER_API_KEY to .env first (Render > Account Settings > API Keys > Create API Key).');
  process.exit(1);
}

// Settings the server or the web build read in production. Local-only and phone-build settings are left out.
const SYNCED = [
  'APP_URL', 'OWNER_EMAIL', 'OWNER_NAME', 'ADMIN_EMAILS',
  'DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_JWT_SECRET',
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY',
  'PLANTNET_API_KEY', 'PLANTNET_DAILY_LIMIT', 'PLANTNET_GUEST_SHARE',
  'GUEST_SCANS_PER_DAY', 'GUEST_SCANS_PER_IP_PER_DAY', 'MEMBER_SCANS_PER_DAY',
  'ANTHROPIC_API_KEY', 'LLM_MODEL', 'LLM_MONTHLY_USD_CAP',
  'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_SECURE', 'MAIL_FROM',
  'CORS_ORIGINS', 'DEMO_PIN', 'DEMO_ADMIN_EMAIL',
];
const REQUIRED = [
  'DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY',
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'OWNER_EMAIL', 'PLANTNET_API_KEY',
];

async function render(method, path, body) {
  const res = await fetch(`https://api.render.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${API_KEY}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Render API ${method} ${path} failed: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// 1. Find the service.
const services = await render('GET', `/services?name=${encodeURIComponent(SERVICE_NAME)}&limit=20`);
const service = services.map((s) => s.service).find((s) => s.name === SERVICE_NAME);
if (!service) {
  console.error(`No Render service named "${SERVICE_NAME}" for this API key. Set RENDER_SERVICE_NAME in .env if it has another name.`);
  process.exit(1);
}
const publicUrl = service.serviceDetails?.url;

// 2. Read what Render has now.
const current = {};
let cursor = '';
for (;;) {
  const page = await render('GET', `/services/${service.id}/env-vars?limit=100${cursor ? `&cursor=${cursor}` : ''}`);
  for (const item of page) current[item.envVar.key] = item.envVar.value;
  if (page.length < 100) break;
  cursor = page[page.length - 1].cursor;
}

// 3. Work out the wanted values.
const wanted = { NODE_VERSION: '24', NODE_ENV: 'production', DEMO_PIN_ENABLED: DEMO_ON ? 'true' : 'false' };
for (const key of SYNCED) {
  const value = (local[key] ?? '').trim();
  if (value) wanted[key] = value;
}
// A localhost APP_URL is only right on this Mac: use the Render address instead.
if (!wanted.APP_URL || /localhost|127\.0\.0\.1/.test(wanted.APP_URL)) {
  if (publicUrl) wanted.APP_URL = publicUrl;
  else delete wanted.APP_URL;
}
// Never replace the encryption secret once Render has one: saved Admin keys would stop decrypting.
if (!current.KEY_ENCRYPTION_SECRET) wanted.KEY_ENCRYPTION_SECRET = randomBytes(32).toString('hex');

if (DEMO_ON && (wanted.DEMO_PIN || current.DEMO_PIN || '').length < 6) {
  console.error('--demo-on needs DEMO_PIN (6+ characters) in .env.');
  process.exit(1);
}

const changed = Object.keys(wanted).filter((k) => current[k] !== wanted[k]);
const missing = REQUIRED.filter((k) => !wanted[k] && !current[k]);

console.log(`Service: ${service.name} (${publicUrl ?? service.id})`);
console.log(changed.length ? `To set: ${changed.join(', ')}` : 'Render already matches .env.');
if (missing.length) console.warn(`Still empty in .env and on Render (the app needs these): ${missing.join(', ')}`);
if (DRY || !changed.length) process.exit(0);

// 4. Write each changed value. Other variables on Render are left alone.
for (const key of changed) await render('PUT', `/services/${service.id}/env-vars/${encodeURIComponent(key)}`, { value: wanted[key] });

// 5. Redeploy. VITE_ values are built into the web app, so a change there needs a clean build.
const clearCache = changed.some((k) => k.startsWith('VITE_')) ? 'clear' : 'do_not_clear';
await render('POST', `/services/${service.id}/deploys`, { clearCache });
console.log(`Saved ${changed.length} setting(s) and started a deploy${clearCache === 'clear' ? ' (clean build)' : ''}. Watch it in Render > Events.`);
