// Bioglow NativeWatch — API + static server.
// Run: npm run build && npm start   (see .env.example for settings)
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, decodeJwt, jwtVerify } from 'jose';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { revokeAppleSignIn } from './apple.js';
import { config } from './config.js';
import { audit, db, newId, now, sql } from './db.js';
import { appUsage, guestRemaining, limits, purgeOldCounters, reserveScan } from './quota.js';
import { emailConfigured, sendMail, templates } from './mailer.js';
import { draftSpecies, LlmError, llmSpend } from './llm.js';
import {
  DEFAULT_COUNTY,
  listCounties,
  listNatives,
  listSpecies,
  matchInvasive,
  matchNative,
  nativeRowToEntry,
  parseNativeInput,
  parseSpeciesInput,
  resolveCounty,
  registryRevision,
  rowToEntry,
  slugify,
} from './registry.js';
import { clean, decryptSecret, encryptSecret, isEmail, purgeRateLimits, rateLimiter } from './security.js';

const PLANTNET_ENDPOINT = (!config.production && process.env.PLANTNET_TEST_ENDPOINT) || 'https://my-api.plantnet.org/v2/identify/all';
const app = express();
app.disable('x-powered-by');

// ---- Security headers ------------------------------------------------------
// The front end is one HTML file with inline script and style, so the policy allows exactly those by hash.
function inlineHashes(tag) {
  try {
    const html = readFileSync(path.join(config.distDir, 'index.html'), 'utf8');
    const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g');
    return [...html.matchAll(re)].filter((m) => m[1].trim()).map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  } catch {
    return [];
  }
}
const scriptHashes = inlineHashes('script');
// Sign-in (email, Google, Apple) goes through Supabase Auth, so the app only needs to reach the Supabase project.
const supabaseHost = config.supabaseUrl;
const csp = [
  "default-src 'self'",
  `script-src 'self' ${scriptHashes.join(' ')}`.trim(),
  "style-src 'self' 'unsafe-inline'", // React sets inline style attributes
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src 'self' ${supabaseHost}`.trim(),
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
app.use(async (_req, res, next) => {
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
  if (config.production || config.appUrl.startsWith('https://')) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  next();
});
app.set('trust proxy', 1);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Access comes from .env, not from the database: OWNER_EMAIL is the owner, anyone listed in ADMIN_EMAILS is an
 * admin, and every other account is a member. Computed on each request, so editing .env and restarting changes access.
 * Owner and admin also need a verified email (see roleOf), so nobody gets access by signing up with someone else's address.
 */
const roleFor = (email) =>
  email === config.ownerEmail ? 'owner' : config.adminEmails.has(email) || (config.demoPinEnabled && email === config.demoEmail) ? 'admin' : 'member';
const isAdminRole = (role) => role === 'owner' || role === 'admin';

const publicUser = (u) =>
  u && {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: u.status,
    createdAt: u.created_at,
    lastLoginAt: u.last_login_at,
  };
const getUserById = (id) => db.prepare('SELECT * FROM profiles WHERE id = ?').get(id);
const getUserByEmail = (email) => db.prepare('SELECT * FROM profiles WHERE email = ?').get(email.toLowerCase());

const isNativeClient = (req) => req.get('x-client') === 'native';

// ---- Supabase ------------------------------------------------------------
// People sign in with supabase-js in the app and send the access token as `Authorization: Bearer`. The server checks
// the token's signature, then keeps a small `profiles` row per person.
const supabaseConfigured = Boolean(config.supabaseUrl && config.supabaseServiceKey);
const adminClient = supabaseConfigured ? createClient(config.supabaseUrl, config.supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const anonClient = config.supabaseUrl && config.supabaseAnonKey ? createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const tokenKeys = config.supabaseJwtSecret
  ? new TextEncoder().encode(config.supabaseJwtSecret)
  : config.supabaseUrl
    ? createRemoteJWKSet(new URL(`${config.supabaseUrl}/auth/v1/.well-known/jwks.json`))
    : null;

async function verifyAccessToken(token) {
  if (!tokenKeys) return null;
  try {
    const { payload } = await jwtVerify(token, tokenKeys, { audience: 'authenticated', issuer: `${config.supabaseUrl}/auth/v1` });
    return payload;
  } catch {
    return null;
  }
}

/**
 * Whether Supabase Auth has confirmed this person owns their email address. Checked with the service key (the access
 * token alone doesn't say), cached briefly. Fails closed: if Supabase can't be asked, the answer is no.
 */
const verifiedCache = new Map();
async function emailVerified(id, email) {
  if (!adminClient) return !config.production; // local development without a service key
  const hit = verifiedCache.get(id);
  if (hit && hit.email === email && hit.until > Date.now()) return hit.ok;
  let ok = false;
  try {
    // supabase-js returns errors instead of throwing (e.g. "User not allowed" when the anon key is used as the service key).
    const { data, error } = await adminClient.auth.admin.getUserById(id);
    if (error) console.error(`[auth] could not check email verification (check SUPABASE_SERVICE_ROLE_KEY): ${error.message}`);
    const u = data?.user;
    if (u && !error && !(u.email_confirmed_at || u.confirmed_at)) console.warn(`[auth] Supabase says ${email} has not confirmed their email`);
    else if (u && String(u.email || '').toLowerCase() !== email) console.warn(`[auth] Supabase has a different email for ${email}'s account`);
    ok = Boolean(u && String(u.email || '').toLowerCase() === email && (u.email_confirmed_at || u.confirmed_at));
  } catch (err) {
    console.error('[auth] could not check email verification:', err.message);
  }
  if (verifiedCache.size > 5000) verifiedCache.clear();
  verifiedCache.set(id, { email, ok, until: Date.now() + (ok ? 10 * 60_000 : 60_000) });
  return ok;
}

/** The person's role, downgraded to member when an owner/admin address isn't verified. */
async function roleOf(u) {
  const role = roleFor(u.email);
  if (role === 'member') return role;
  if (await emailVerified(u.id, u.email)) return role;
  console.warn(`[auth] ${u.email} matches an admin address but is not verified — treated as a member`);
  return 'member';
}

/** The profile for a verified token, created on a person's first request. */
async function profileFor(payload) {
  const email = String(payload.email || '').trim().toLowerCase();
  if (!payload.sub || !email) return null;
  let u = await getUserById(payload.sub);
  if (!u) {
    const meta = payload.user_metadata ?? {};
    const name = clean(meta.name || meta.full_name, 120) || email.split('@')[0];
    // Supabase Auth is the source of truth: a profile left over from an account that was deleted and re-created goes.
    // Only for a verified address, so an unverified sign-up can never remove someone else's profile and scans.
    if (await db.prepare('SELECT 1 AS x FROM profiles WHERE email = ? AND id <> ?').get(email, payload.sub)) {
      if (!(await emailVerified(payload.sub, email))) return null;
    }
    await db.prepare('DELETE FROM profiles WHERE email = ? AND id <> ?').run(email, payload.sub);
    await db
      .prepare('INSERT INTO profiles (id, email, name, status, created_at, last_login_at) VALUES (?,?,?,?,?,?) ON CONFLICT (id) DO NOTHING')
      .run(payload.sub, email, name, 'active', now(), now());
    await audit(null, 'account.created', `<${email}>`);
    u = await getUserById(payload.sub);
  } else if (u.email !== email) {
    await db.prepare('UPDATE profiles SET email = ? WHERE id = ?').run(email, u.id);
    u = { ...u, email };
  }
  return u;
}

function maskKey(row) {
  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    masked: `••••••••${row.last4}`,
    active: Boolean(row.active),
    createdBy: row.created_by_email ?? null,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    useCount: row.use_count,
  };
}

async function activePlantnetKey() {
  const row = await db.prepare("SELECT * FROM api_keys WHERE provider = 'plantnet' AND active = 1 LIMIT 1").get();
  if (row) {
    try {
      return { id: row.id, value: decryptSecret(row) };
    } catch {
      console.error('[keys] could not decrypt active key — was KEY_ENCRYPTION_SECRET changed?');
    }
  }
  return config.envPlantnetKey ? { id: null, value: config.envPlantnetKey } : null;
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
// CORS: only our own app origins (the native app shells) may call the API from another origin.
app.use('/api', async (req, res, next) => {
  const origin = req.get('origin');
  if (origin && config.corsOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization, x-ir96, x-client, x-device-id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use('/api', async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  // CSRF guard: state-changing requests must come from our own front end.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('x-ir96') !== '1') {
    return res.status(403).json({ error: 'Missing request header.' });
  }
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '');
  if (m) {
    const payload = await verifyAccessToken(m[1]);
    if (payload) {
      // The demo account only works inside a session the server started, until it expires.
      const isDemo = String(payload.email || '').trim().toLowerCase() === config.demoEmail;
      const demo = isDemo && payload.session_id ? await db.prepare('SELECT expires_at FROM demo_sessions WHERE session_id = ?').get(String(payload.session_id)) : null;
      if (!isDemo || (config.demoPinEnabled && demo && demo.expires_at > now())) {
        const u = await profileFor(payload);
        if (u && u.status === 'active') req.user = { ...u, role: await roleOf(u) };
      }
    }
  }
  next();
});

const requireUser = async (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Sign in required.' }));
const requireAdmin = async (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Sign in required.' });
  if (isNativeClient(req)) return res.status(403).json({ error: 'Admin tools are available on the web app only.' });
  return isAdminRole(req.user.role) ? next() : res.status(403).json({ error: 'Admin access required.' });
};
const requireOwner = async (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Sign in required.' });
  if (isNativeClient(req)) return res.status(403).json({ error: 'Admin tools are available on the web app only.' });
  return req.user.role === 'owner' ? next() : res.status(403).json({ error: 'Owner access required.' });
};

const json = express.json({ limit: '32kb' });
const identifyLimit = rateLimiter({ name: 'identify', windowMs: 60 * 1000, max: 20 });

// ---------------------------------------------------------------------------
// Public endpoints
// ---------------------------------------------------------------------------
app.get('/api/health', async (req, res) => {
  // ?deep=1 also touches the database. Point the uptime monitor at it: it checks Postgres and keeps a free Supabase project awake.
  if (req.query.deep) {
    try {
      await db.prepare('SELECT 1 AS ok').get();
    } catch {
      return res.status(503).json({ ok: false, service: 'nativewatch', database: false });
    }
    return res.json({ ok: true, service: 'nativewatch', database: true });
  }
  res.json({ ok: true, service: 'nativewatch' });
});

app.get('/api/config', async (req, res) => {
  const managed = (await db.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE provider = 'plantnet' AND active = 1").get()).n > 0;
  res.json({
    plantnet: { active: managed || Boolean(config.envPlantnetKey), source: managed ? 'admin' : config.envPlantnetKey ? 'env' : 'none' },
    guest: { perDay: limits.guestPerDay, remaining: await guestRemaining(clean(req.get('x-device-id'), 64), req.ip) },
    demoPin: config.demoPinEnabled,
  });
});

// The invasive list the app checks scans against. Public: anyone can read it.
app.get('/api/registry', async (req, res) => {
  const county = await resolveCounty(req.query.county);
  res.json({
    county,
    counties: await listCounties(),
    revision: await registryRevision(county),
    invasives: await listSpecies({ county }),
    natives: await listNatives(),
  });
});

/** Store a signed-in person's live scan, checked here against the admin-managed list. */
async function saveScan(user, plantnet, q) {
  const results = Array.isArray(plantnet?.results) ? plantnet.results : [];
  const top = results[0];
  if (!top?.species?.scientificNameWithoutAuthor) return null;
  const sci = top.species.scientificNameWithoutAuthor;
  const county = await resolveCounty(q.county);
  const invasive = await matchInvasive(sci, county);
  const status = invasive ? 'invasive' : await matchNative(sci) ? 'native' : 'unlisted';
  const num = (v, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const id = newId();
  await db.prepare(
    `INSERT INTO scans (id, user_id, created_at, scientific_name, common_name, family, score, registry_status, species_id, lat, lng, location_label, alternatives, county_id)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    user.id,
    now(),
    sci,
    top.species.commonNames?.[0] ?? sci,
    top.species.family?.scientificNameWithoutAuthor ?? null,
    Number(top.score) || 0,
    status,
    invasive?.id ?? null,
    num(q.lat, -90, 90),
    num(q.lng, -180, 180),
    clean(q.site, 120) || null,
    JSON.stringify(results.slice(1, 4).map((r) => ({ name: r.species?.scientificNameWithoutAuthor, score: r.score }))),
    county,
  );
  return { scanId: id, registryStatus: status, speciesId: invasive?.id ?? null };
}

// Pl@ntNet proxy: the key never leaves the server. Signed-in people's scans are saved to their account.
app.post('/api/identify', express.raw({ type: 'image/*', limit: '8mb' }), async (req, res) => {
  if (!(await identifyLimit(req.ip))) return res.status(429).json({ error: 'Too many scans — wait a minute.' });
  const key = await activePlantnetKey();
  if (!key) return res.status(503).json({ error: 'No Pl@ntNet key is configured.' });
  if (!req.body?.length) return res.status(400).json({ error: 'Send the photo as an image/* request body.' });
  const quota = await reserveScan({ user: req.user, deviceId: clean(req.get('x-device-id'), 64), ip: req.ip });
  if (!quota.ok) return res.status(quota.status).json({ error: quota.error });
  // Pl@ntNet processed the photo when it answered with results or "no plant found" (404). Anything else (network error,
  // timeout, bad key, their own limit, 5xx) gives the scan back.
  let refunded = false;
  const refund = async () => {
    if (refunded) return;
    refunded = true;
    await quota.refund().catch((err) => console.error('[quota] refund failed:', err.message));
  };
  try {
    const form = new FormData();
    form.append('images', new Blob([req.body], { type: req.get('content-type') || 'image/jpeg' }), 'capture.jpg');
    form.append('organs', 'auto');
    const url = `${PLANTNET_ENDPOINT}?api-key=${encodeURIComponent(key.value)}&lang=en&nb-results=5&include-related-images=false`;
    const upstream = await fetch(url, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) });
    if (key.id) {
      await db.prepare('UPDATE api_keys SET last_used_at = ?, use_count = use_count + 1 WHERE id = ?').run(now(), key.id);
    }
    const body = await upstream.text();
    if (!upstream.ok && upstream.status !== 404) {
      // Their 401/429/5xx would read as "sign in" or "your limit" in the app, so it gets a plain "unavailable" instead.
      console.error(`[identify] Pl@ntNet answered HTTP ${upstream.status}: ${body.slice(0, 200)}`);
      await refund();
      return res.status(502).json({ error: 'Plant identification is unavailable right now. Please try again in a few minutes.' });
    }
    if (upstream.ok && req.user) {
      try {
        const data = JSON.parse(body);
        const saved = await saveScan(req.user, data, req.query);
        if (saved) return res.json({ ...data, saved });
      } catch (err) {
        console.error('[scans] could not save scan:', err.message);
      }
    }
    res.status(upstream.status).type('application/json').send(body);
  } catch (err) {
    console.error('[identify] Pl@ntNet request failed:', err.name, err.message);
    await refund();
    const timedOut = err.name === 'TimeoutError';
    res.status(timedOut ? 504 : 502).json({ error: timedOut ? 'Pl@ntNet took too long to answer. Try again.' : 'Pl@ntNet could not be reached. Try again.' });
  }
});

// Contact form → emailed to the owner only, with reply-to set to the sender. No automatic email goes to the typed-in
// address: that would let anyone use the form to send mail from our domain to strangers.
const contactLimit = rateLimiter({ name: 'contact', windowMs: 60 * 60 * 1000, max: 5 });
const CONTACT_TOPICS = new Set(['General question', 'Report a problem', 'Data correction', 'Partnership', 'Other']);
app.post('/api/contact', json, async (req, res) => {
  if (!(await contactLimit(req.ip))) return res.status(429).json({ error: 'Too many messages from this network. Try again later.' });
  if (clean(req.body?.website, 200)) return res.json({ ok: true }); // honeypot
  const name = clean(req.body?.name, 120);
  const email = clean(req.body?.email, 254).toLowerCase();
  const subject = clean(req.body?.subject, 60);
  const message = clean(req.body?.message, 4000);
  if (!name || !isEmail(email) || !CONTACT_TOPICS.has(subject) || message.length < 10) {
    return res.status(400).json({ error: 'Name, a valid email, a topic and a message (10+ characters) are required.' });
  }
  const c = { name, email, subject, message, created_at: now() };
  await audit(null, 'contact.received', `${name} <${email}> — ${subject}`);
  await sendMail({ to: config.ownerEmail, replyTo: email, ...templates.contactToOwner(c) });
  res.status(201).json({ ok: true });
});

// ---------------------------------------------------------------------------
// Auth: Supabase does sign-up, sign-in, Google/Apple and password reset; these cover what only the server can do.
// ---------------------------------------------------------------------------
app.get('/api/auth/me', async (req, res) => {
  if (!req.user) return res.json({ user: null });
  await db.prepare('UPDATE profiles SET last_login_at = ? WHERE id = ?').run(now(), req.user.id);
  const accepted = await db.prepare('SELECT 1 AS ok FROM legal_acceptance WHERE user_id = ? LIMIT 1').get(req.user.id);
  const isDemo = config.demoPinEnabled && req.user.email === config.demoEmail; // sponsor demos skip the sign-up consent
  res.json({ user: publicUser(req.user), needsTerms: !accepted && !isDemo });
});

// The person ticked the Terms of Use and Privacy Policy box; keep which version and when.
app.post('/api/auth/terms', json, requireUser, async (req, res) => {
  if (req.body?.accepted !== true) return res.status(400).json({ error: 'Please accept the Terms of Use and Privacy Policy.' });
  await db.prepare('INSERT INTO legal_acceptance (user_id, version, accepted_at) VALUES (?,?,?)').run(req.user.id, clean(req.body?.version, 40) || 'unknown', now());
  res.json({ ok: true });
});

// ---- Sponsor demo PIN (off unless DEMO_PIN_ENABLED=true) --------------------
const demoLimit = rateLimiter({ name: 'demo-pin', windowMs: 15 * 60 * 1000, max: 5 });
app.post('/api/auth/demo', json, async (req, res) => {
  if (!config.demoPinEnabled || isNativeClient(req)) return res.status(404).json({ error: 'Not found.' });
  if (!adminClient || !anonClient) return res.status(503).json({ error: 'Sign-in is not set up on this server.' });
  if (!(await demoLimit(req.ip))) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
  const a = Buffer.from(createHash('sha256').update(String(req.body?.pin ?? '')).digest('hex'));
  const b = Buffer.from(createHash('sha256').update(config.demoPin).digest('hex'));
  if (!timingSafeEqual(a, b)) return res.status(401).json({ error: 'Incorrect PIN.' });
  // A throwaway account with a fresh random password each time, signed in on the server.
  const password = `${newId()}${newId()}`;
  let user = await getUserByEmail(config.demoEmail);
  if (user) {
    await adminClient.auth.admin.updateUserById(user.id, { password });
  } else {
    const created = await adminClient.auth.admin.createUser({ email: config.demoEmail, password, email_confirm: true, user_metadata: { name: 'Sponsor Demo' } });
    if (created.error) return res.status(502).json({ error: 'Could not start the demo session.' });
  }
  const signed = await anonClient.auth.signInWithPassword({ email: config.demoEmail, password });
  if (signed.error || !signed.data.session) return res.status(502).json({ error: 'Could not start the demo session.' });
  const { access_token, refresh_token } = signed.data.session;
  const sid = decodeJwt(access_token).session_id;
  if (sid) {
    await db
      .prepare('INSERT INTO demo_sessions (session_id, expires_at) VALUES (?,?) ON CONFLICT (session_id) DO UPDATE SET expires_at = EXCLUDED.expires_at')
      .run(String(sid), new Date(Date.now() + config.demoSessionHours * 36e5).toISOString());
  }
  await db.prepare("DELETE FROM demo_sessions WHERE expires_at < ?").run(now());
  await audit({ id: null, email: config.demoEmail }, 'auth.login.demo_pin');
  res.json({ session: { access_token, refresh_token } });
});

// ---- Delete my account (required by the App Store and Google Play) ----------
app.delete('/api/auth/account', json, requireUser, async (req, res) => {
  const u = req.user;
  if (roleFor(u.email) === 'owner') return res.status(403).json({ error: 'The owner account cannot be deleted here.' });
  if (req.body?.confirm !== 'DELETE') return res.status(400).json({ error: 'Type DELETE to confirm.' });
  if (!adminClient) return res.status(503).json({ error: 'Sign-in is not set up on this server.' });
  const appleRevoked = await revokeAppleSignIn(typeof req.body.appleCode === 'string' ? req.body.appleCode : '');
  const gone = await adminClient.auth.admin.deleteUser(u.id);
  if (gone.error && !/not found/i.test(gone.error.message)) return res.status(502).json({ error: 'Could not delete the account. Try again.' });
  // Foreign keys remove the person's scans and legal acceptances.
  await db.prepare('DELETE FROM outbox WHERE to_addr = ?').run(u.email);
  await db.prepare('DELETE FROM profiles WHERE id = ?').run(u.id);
  await audit({ id: null, email: 'deleted-user' }, 'account.deleted', 'by the account holder');
  res.json({ ok: true, appleRevoked });
});

// ---------------------------------------------------------------------------
// Admins (env-listed) and owner: API keys, activity
// ---------------------------------------------------------------------------
const KEY_PROVIDERS = new Set(['plantnet']);

app.post('/api/admin/users/:id/reset', requireOwner, async (req, res) => {
  const u = await getUserById(req.params.id);
  if (!u || u.status === 'disabled') return res.status(404).json({ error: 'User not found.' });
  if (!anonClient) return res.status(503).json({ error: 'Sign-in is not set up on this server.' });
  const sent = await anonClient.auth.resetPasswordForEmail(u.email, { redirectTo: config.appUrl });
  if (sent.error) return res.status(502).json({ error: 'Could not send the reset email.' });
  await audit(req.user, 'auth.reset_sent', u.email);
  res.json({ ok: true });
});

app.get('/api/admin/usage', requireAdmin, async (_req, res) => res.json(await appUsage()));

app.get('/api/admin/keys', requireAdmin, async (_req, res) => {
  const rows = await db
    .prepare('SELECT k.*, u.email AS created_by_email FROM api_keys k LEFT JOIN profiles u ON u.id = k.created_by ORDER BY k.created_at DESC')
    .all();
  res.json({ keys: rows.map(maskKey), envFallback: Boolean(config.envPlantnetKey) });
});

app.post('/api/admin/keys', json, requireAdmin, async (req, res) => {
  const provider = clean(req.body?.provider || 'plantnet', 40);
  const label = clean(req.body?.label, 80);
  const value = clean(req.body?.value, 400);
  if (!KEY_PROVIDERS.has(provider)) return res.status(400).json({ error: 'Unsupported provider.' });
  if (!label || value.length < 8) return res.status(400).json({ error: 'A label and a full API key are required.' });
  const id = newId();
  const enc = encryptSecret(value);
  const activate = req.body?.activate !== false;
  await db.tx(async (t) => {
    if (activate) await t.prepare('UPDATE api_keys SET active = 0 WHERE provider = ?').run(provider);
    await t.prepare('INSERT INTO api_keys (id, provider, label, ciphertext, iv, tag, last4, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(
      id, provider, label, enc.ciphertext, enc.iv, enc.tag, value.slice(-4), activate ? 1 : 0, req.user.id, now(),
    );
  });
  await audit(req.user, 'key.added', `${provider} "${label}" ••••${value.slice(-4)}${activate ? ' (activated)' : ''}`);
  res.status(201).json({ ok: true });
});

app.post('/api/admin/keys/:id/activate', requireAdmin, async (req, res) => {
  const k = await db.prepare('SELECT * FROM api_keys WHERE id = ?').get(req.params.id);
  if (!k) return res.status(404).json({ error: 'Key not found.' });
  await db.tx(async (t) => {
    await t.prepare('UPDATE api_keys SET active = 0 WHERE provider = ?').run(k.provider);
    await t.prepare('UPDATE api_keys SET active = 1 WHERE id = ?').run(k.id);
  });
  await audit(req.user, 'key.activated', `${k.provider} "${k.label}" ••••${k.last4}`);
  res.json({ ok: true });
});

app.post('/api/admin/keys/:id/deactivate', requireAdmin, async (req, res) => {
  const k = await db.prepare('SELECT * FROM api_keys WHERE id = ?').get(req.params.id);
  if (!k) return res.status(404).json({ error: 'Key not found.' });
  await db.prepare('UPDATE api_keys SET active = 0 WHERE id = ?').run(k.id);
  await audit(req.user, 'key.deactivated', `${k.provider} "${k.label}" ••••${k.last4}`);
  res.json({ ok: true });
});

app.delete('/api/admin/keys/:id', requireAdmin, async (req, res) => {
  const k = await db.prepare('SELECT * FROM api_keys WHERE id = ?').get(req.params.id);
  if (!k) return res.status(404).json({ error: 'Key not found.' });
  await db.prepare('DELETE FROM api_keys WHERE id = ?').run(k.id);
  await audit(req.user, 'key.deleted', `${k.provider} "${k.label}" ••••${k.last4}`);
  res.json({ ok: true });
});

app.get('/api/admin/audit', requireAdmin, async (req, res) => {
  // Admins see key activity; the owner sees everything.
  const rows =
    req.user.role === 'owner'
      ? await db.prepare('SELECT at, actor, action, detail FROM audit ORDER BY id DESC LIMIT 100').all()
      : await db
          .prepare("SELECT at, actor, action, detail FROM audit WHERE action LIKE 'key.%' OR action LIKE 'species.%' ORDER BY id DESC LIMIT 100")
          .all();
  res.json({ events: rows });
});

app.get('/api/admin/outbox', requireOwner, async (_req, res) => {
  const rows = await db.prepare('SELECT id, at, to_addr AS "to", subject, delivered, error FROM outbox ORDER BY id DESC LIMIT 50').all();
  res.json({ messages: rows, emailConfigured: emailConfigured() });
});

// ---------------------------------------------------------------------------
// Scans saved to accounts
// ---------------------------------------------------------------------------
const scanRow = (r) => ({
  id: r.id,
  createdAt: r.created_at,
  scientificName: r.scientific_name,
  commonName: r.common_name,
  score: r.score,
  registryStatus: r.registry_status,
  speciesId: r.species_id,
  lat: r.lat,
  lng: r.lng,
  site: r.location_label,
  ...(r.observer !== undefined ? { observer: r.observer } : {}),
});

app.get('/api/scans', requireUser, async (req, res) => {
  const rows = await db.prepare('SELECT * FROM scans WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').all(req.user.id);
  const total = (await db.prepare('SELECT COUNT(*) AS n FROM scans WHERE user_id = ?').get(req.user.id)).n;
  res.json({ total, scans: rows.map(scanRow) });
});

// ---------------------------------------------------------------------------
// Admins: the invasive plant list and community scans
// ---------------------------------------------------------------------------
app.get('/api/admin/species', requireAdmin, async (req, res) => {
  const county = await resolveCounty(req.query.county);
  res.json({ county, counties: await listCounties({ includeInactive: true }), revision: await registryRevision(county), species: await listSpecies({ county, includeInactive: true }) });
});

// ---- Counties ----
app.get('/api/admin/counties', requireAdmin, async (_req, res) => res.json({ counties: await listCounties({ includeInactive: true }) }));

app.post('/api/admin/counties', express.json({ limit: '8kb' }), requireAdmin, async (req, res) => {
  const name = clean(req.body?.name, 80).replace(/\s+county$/i, '');
  const state = clean(req.body?.state, 2).toUpperCase();
  if (!name || !/^[A-Z]{2}$/.test(state)) return res.status(400).json({ error: 'Enter a county name and a two-letter state.' });
  const id = `${slugify(name)}-${state.toLowerCase()}`;
  if (await db.prepare('SELECT 1 FROM counties WHERE id = ?').get(id)) return res.status(409).json({ error: `${name} County, ${state} already exists.` });
  const sort = (await db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM counties').get()).n;
  await db.prepare("INSERT INTO counties (id, name, state, active, list_status, note, sort) VALUES (?,?,?,1,'starter',?,?)").run(id, `${name} County`, state, clean(req.body?.note, 400), sort);
  await audit(req.user, 'county.added', `${name} County, ${state}`);
  res.status(201).json({ counties: await listCounties({ includeInactive: true }) });
});

app.put('/api/admin/counties/:id', express.json({ limit: '8kb' }), requireAdmin, async (req, res) => {
  const c = await db.prepare('SELECT * FROM counties WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'County not found.' });
  const active = req.body?.active === undefined ? c.active : req.body.active ? 1 : 0;
  const listStatus = ['verified', 'starter'].includes(req.body?.listStatus) ? req.body.listStatus : c.list_status;
  const eddmapsUrl = typeof req.body?.eddmapsUrl === 'string' ? (/^https:\/\//.test(req.body.eddmapsUrl.trim()) ? req.body.eddmapsUrl.trim() : null) : c.eddmaps_url;
  await db.prepare('UPDATE counties SET active = ?, list_status = ?, eddmaps_url = ?, note = ? WHERE id = ?').run(active, listStatus, eddmapsUrl, clean(req.body?.note ?? c.note, 400), c.id);
  await audit(req.user, 'county.updated', c.name);
  res.json({ counties: await listCounties({ includeInactive: true }) });
});

// ---- Native plants ----
app.get('/api/admin/natives', requireAdmin, async (_req, res) => res.json({ natives: await listNatives({ includeInactive: true }) }));

async function upsertNative(req, res, existing) {
  const parsed = parseNativeInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const t = now();
  const id = existing?.id ?? slugify(parsed.entry.scientificName);
  if (existing) {
    await db.prepare('UPDATE native_plants SET details = ?, active = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(JSON.stringify(parsed.entry), parsed.active ? 1 : 0, t, req.user.email, id);
  } else {
    if (await db.prepare('SELECT 1 FROM native_plants WHERE id = ?').get(id)) return res.status(409).json({ error: `${parsed.entry.scientificName} is already on the native list.` });
    await db.prepare('INSERT INTO native_plants (id, details, active, updated_at, updated_by) VALUES (?,?,?,?,?)').run(id, JSON.stringify(parsed.entry), parsed.active ? 1 : 0, t, req.user.email);
  }
  await audit(req.user, existing ? 'native.updated' : 'native.added', `${parsed.entry.commonName} (${parsed.entry.scientificName})`);
  return res.status(existing ? 200 : 201).json({ native: nativeRowToEntry(await db.prepare('SELECT * FROM native_plants WHERE id = ?').get(id)) });
}
app.post('/api/admin/natives', express.json({ limit: '16kb' }), requireAdmin, async (req, res) => await upsertNative(req, res, null));
app.put('/api/admin/natives/:id', express.json({ limit: '16kb' }), requireAdmin, async (req, res) => {
  const existing = await db.prepare('SELECT * FROM native_plants WHERE id = ?').get(req.params.id);
  return existing ? await upsertNative(req, res, existing) : res.status(404).json({ error: 'Native plant not found.' });
});
app.delete('/api/admin/natives/:id', requireAdmin, async (req, res) => {
  const existing = await db.prepare('SELECT * FROM native_plants WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Native plant not found.' });
  await db.prepare('DELETE FROM native_plants WHERE id = ?').run(existing.id);
  await audit(req.user, 'native.deleted', JSON.parse(existing.details).commonName);
  res.json({ ok: true });
});

async function upsertSpecies(req, res, existing) {
  const parsed = await parseSpeciesInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const { entry, active } = parsed;
  const county = existing?.county_id ?? await resolveCounty(req.query.county ?? req.body?.county);
  const clash = await db.prepare('SELECT id FROM invasive_species WHERE county_id = ? AND lower(scientific_name) = lower(?)').get(county, entry.scientificName);
  if (clash && clash.id !== existing?.id) return res.status(409).json({ error: `${entry.scientificName} is already on the list.` });

  const t = now();
  if (existing) {
    await db.prepare(
      'UPDATE invasive_species SET scientific_name = ?, common_name = ?, tier = ?, details = ?, active = ?, updated_at = ?, updated_by = ? WHERE id = ?',
    ).run(entry.scientificName, entry.commonName, entry.tier, JSON.stringify(entry), active ? 1 : 0, t, req.user.email, existing.id);
    await audit(req.user, 'species.updated', `${entry.commonName} (${entry.scientificName})${active ? '' : ' — inactive'}`);
    return res.json({ species: rowToEntry(await db.prepare('SELECT * FROM invasive_species WHERE id = ?').get(existing.id)) });
  }
  let id = slugify(entry.scientificName) || newId();
  if (county !== DEFAULT_COUNTY) id = `${county}-${id}`;
  if (await db.prepare('SELECT 1 FROM invasive_species WHERE id = ?').get(id)) id = `${id}-${newId().slice(0, 6)}`;
  await db.prepare(
    'INSERT INTO invasive_species (id, county_id, scientific_name, common_name, tier, details, active, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)',
  ).run(id, county, entry.scientificName, entry.commonName, entry.tier, JSON.stringify(entry), active ? 1 : 0, t, t, req.user.email);
  await audit(req.user, 'species.added', `${entry.commonName} (${entry.scientificName}), tier ${entry.tier}`);
  return res.status(201).json({ species: rowToEntry(await db.prepare('SELECT * FROM invasive_species WHERE id = ?').get(id)) });
}

app.post('/api/admin/species', express.json({ limit: '64kb' }), requireAdmin, async (req, res) => await upsertSpecies(req, res, null));

// AI first draft for the species form. Nothing is saved here: the admin reviews, edits and saves it as a draft or approved.
app.get('/api/admin/llm', requireAdmin, async (_req, res) => res.json(await llmSpend()));
const draftLimit = rateLimiter({ name: 'ai-draft', windowMs: 60 * 1000, max: 6 });
app.post('/api/admin/species/draft', express.json({ limit: '4kb' }), requireAdmin, async (req, res) => {
  if (!(await draftLimit(req.user.id))) return res.status(429).json({ error: 'Slow down: wait a minute before drafting again.' });
  const scientificName = clean(req.body?.scientificName, 120);
  const commonName = clean(req.body?.commonName, 120);
  if (!/^[A-Za-z×-]+ [a-z×-]+/.test(scientificName)) return res.status(400).json({ error: 'Enter the scientific name first (Genus species).' });
  const countyId = await resolveCounty(req.body?.county);
  const county = (await listCounties({ includeInactive: true })).find((c) => c.id === countyId);
  try {
    const out = await draftSpecies({
      scientificName,
      commonName,
      county: county ? `${county.name}, ${county.state}` : 'Illinois',
      force: req.body?.regenerate === true,
    });
    if (!out.cached) await audit(req.user, 'species.ai_draft', `${scientificName} ($${out.spend.usd} of $${out.spend.cap} this month)`);
    return res.json(out);
  } catch (e) {
    if (e instanceof LlmError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

app.put('/api/admin/species/:id', express.json({ limit: '64kb' }), requireAdmin, async (req, res) => {
  const existing = await db.prepare('SELECT * FROM invasive_species WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Species not found.' });
  return await upsertSpecies(req, res, existing);
});

app.delete('/api/admin/species/:id', requireAdmin, async (req, res) => {
  const existing = await db.prepare('SELECT * FROM invasive_species WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Species not found.' });
  await db.prepare('DELETE FROM invasive_species WHERE id = ?').run(existing.id);
  // Keep the timestamp moving so the revision changes even when the newest row was the one deleted.
  await db.prepare('UPDATE invasive_species SET updated_at = ? WHERE id = (SELECT id FROM invasive_species WHERE county_id = ? ORDER BY updated_at DESC LIMIT 1)').run(now(), existing.county_id);
  await audit(req.user, 'species.deleted', `${existing.common_name} (${existing.scientific_name})`);
  res.json({ ok: true });
});

app.get('/api/admin/scans', requireAdmin, async (_req, res) => {
  const rows = await db
    .prepare('SELECT s.*, u.name AS observer FROM scans s JOIN profiles u ON u.id = s.user_id ORDER BY s.created_at DESC LIMIT 100')
    .all();
  const counts = Object.fromEntries(
    (await db.prepare('SELECT registry_status AS status, COUNT(*) AS n FROM scans GROUP BY registry_status').all()).map((r) => [r.status, r.n]),
  );
  res.json({ scans: rows.map(scanRow), counts: { invasive: counts.invasive ?? 0, native: counts.native ?? 0, unlisted: counts.unlisted ?? 0 } });
});

app.use('/api', async (_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use('/api', (err, _req, res, _next) => {
  console.error('[api]', err);
  res.status(500).json({ error: 'Server error.' });
});

// ---------------------------------------------------------------------------
// Static front end
// ---------------------------------------------------------------------------
// Android app for direct install (outside the Play Store). Kept out of public/ so the APK isn't bundled inside itself.
const androidApk = fileURLToPath(new URL('../downloads/NativeWatch.apk', import.meta.url));
app.get('/download/android', (_req, res) => {
  if (!existsSync(androidApk)) return res.status(404).type('text').send('The Android app is not available right now.');
  res.setHeader('Cache-Control', 'no-cache');
  res.type('application/vnd.android.package-archive').download(androidApk, 'NativeWatch.apk');
});

// Password-reset emails asked for in a phone app land here. A tap (not a redirect) opens the app reliably from any mail app.
app.get('/auth/app', (req, res) => {
  const code = typeof req.query.code === 'string' && /^[\w-]{1,200}$/.test(req.query.code) ? req.query.code : '';
  const body = code
    ? `<h1>Choose a new password</h1><p>Open this page on the phone where you asked for the reset, then tap the button.</p>
<a href="org.infiniterobotics96.nativewatch://auth?code=${code}">Open NativeWatch</a>`
    : '<h1>This link has expired</h1><p>Open NativeWatch on your phone, go to Sign In and tap “Forgot password?” to get a new one.</p>';
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>NativeWatch</title>
<style>body{font:17px/1.5 system-ui,sans-serif;max-width:26rem;margin:15vh auto 0;padding:0 1.25rem;color:#26331b;background:#f7f7ef}h1{font-size:1.5rem;color:#4a6a32}a{display:block;margin-top:1.5rem;padding:.9rem;text-align:center;background:#4a6a32;color:#fff;text-decoration:none;border-radius:2px}</style></head><body>${body}</body></html>`);
});

if (existsSync(config.distDir)) {
  app.use(express.static(config.distDir, { index: 'index.html' }));
  app.get(/^\/(?!api\/).*/, async (_req, res) => res.sendFile(path.join(config.distDir, 'index.html')));
}

const purge = () => Promise.all([purgeOldCounters(), purgeRateLimits()]);
await purge();
setInterval(() => purge().catch((err) => console.error('[purge]', err.message)), 6 * 36e5).unref();
if (!supabaseConfigured) console.warn('[auth] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set: sign-in, demo PIN and account deletion are unavailable.');
console.log(`[admin] Admin access: owner ${config.ownerEmail}${config.adminEmails.size ? `, plus ${[...config.adminEmails].join(', ')}` : ' (ADMIN_EMAILS is empty)'}`);
const server = app.listen(config.port, () => {
  console.log(`Bioglow NativeWatch server on ${config.appUrl} (port ${config.port}) — email ${emailConfigured() ? 'via SMTP' : 'to console (SMTP not set)'}`);
});

// Render (and most hosts) send SIGTERM on every deploy: finish in-flight requests, then close the database pool.
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    console.log(`[server] ${sig} received — finishing open requests`);
    setTimeout(() => process.exit(1), 25_000).unref();
    server.close(async () => {
      await sql.end({ timeout: 5 }).catch(() => {});
      process.exit(0);
    });
    server.closeIdleConnections?.();
  });
}
