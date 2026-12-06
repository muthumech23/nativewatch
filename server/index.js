// Bioglow NativeWatch — API + static server.
// Run: npm run build && npm start   (see .env.example for settings)
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { readFileSync } from 'node:fs';
import { config } from './config.js';
import { audit, db, newId, now } from './db.js';
import { appUsage, checkScan, guestRemaining, limits, purgeOldCounters } from './quota.js';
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
import {
  clean,
  decryptSecret,
  encryptSecret,
  hashPassword,
  hashToken,
  isEmail,
  randomToken,
  rateLimiter,
  validatePassword,
  verifyPassword,
} from './security.js';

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
// Google / Apple sign-in load their own scripts and open a popup. Allowed only when a provider is set up.
const GOOGLE_HOSTS = config.googleClientIds.size ? ['https://accounts.google.com', 'https://apis.google.com'] : [];
const APPLE_HOSTS = config.appleClientIds.size ? ['https://appleid.cdn-apple.com', 'https://appleid.apple.com'] : [];
const socialHosts = [...GOOGLE_HOSTS, ...APPLE_HOSTS].join(' ');
const csp = [
  "default-src 'self'",
  `script-src 'self' ${scriptHashes.join(' ')} ${socialHosts}`.trim(),
  `style-src 'self' 'unsafe-inline' ${GOOGLE_HOSTS.join(' ')}`.trim(), // React sets inline style attributes
  `img-src 'self' data: blob: ${GOOGLE_HOSTS.length ? 'https://*.googleusercontent.com' : ''}`.trim(),
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src 'self' ${socialHosts}`.trim(),
  `frame-src ${GOOGLE_HOSTS.length ? 'https://accounts.google.com' : "'none'"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
app.use((_req, res, next) => {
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
 */
const roleFor = (email) =>
  email === config.ownerEmail ? 'owner' : config.adminEmails.has(email) || (config.demoPinEnabled && email === config.demoEmail) ? 'admin' : 'member';
const isAdminRole = (role) => role === 'owner' || role === 'admin';

const publicUser = (u) =>
  u && {
    id: u.id,
    email: u.email,
    name: u.name,
    role: roleFor(u.email),
    status: u.status,
    createdAt: u.created_at,
    lastLoginAt: u.last_login_at,
  };
const getUserById = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const getUserByEmail = (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());

function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((c) => c.trim().split('='))
      .filter(([k, v]) => k && v)
      .map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]),
  );
}

function setSessionCookie(res, token, maxAgeSec) {
  const secure = config.production || config.appUrl.startsWith('https://');
  res.setHeader(
    'Set-Cookie',
    `${config.cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`,
  );
}

function createSession(res, user, hours = config.sessionDays * 24) {
  const token = randomToken();
  const expires = new Date(Date.now() + hours * 36e5).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(hashToken(token), user.id, now(), expires);
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now(), user.id);
  setSessionCookie(res, token, Math.round(hours * 3600));
  return token;
}

/** Native apps can't use the cookie (their page origin differs from the API), so they get the session token to send as a Bearer header. */
const isNativeClient = (req) => req.get('x-client') === 'native';
const sessionBody = (req, token, user) => ({ user: publicUser(user), ...(isNativeClient(req) ? { sessionToken: token } : {}) });

/** The session token from the cookie (web) or an Authorization: Bearer header (native apps). */
function requestToken(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') || '');
  return m ? m[1] : parseCookies(req.headers.cookie)[config.cookieName];
}

function createSetupToken(userId) {
  const token = randomToken();
  const expires = new Date(Date.now() + config.inviteHours * 36e5).toISOString();
  db.prepare("UPDATE tokens SET used_at = ? WHERE user_id = ? AND purpose = 'setup' AND used_at IS NULL").run(now(), userId);
  db.prepare("INSERT INTO tokens (token_hash, user_id, purpose, expires_at) VALUES (?,?, 'setup', ?)").run(hashToken(token), userId, expires);
  return `${config.appUrl}/?invite=${token}`;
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

function activePlantnetKey() {
  const row = db.prepare("SELECT * FROM api_keys WHERE provider = 'plantnet' AND active = 1 LIMIT 1").get();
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
app.use('/api', (req, res, next) => {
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

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  // CSRF guard: state-changing requests must come from our own front end.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('x-ir96') !== '1') {
    return res.status(403).json({ error: 'Missing request header.' });
  }
  const token = requestToken(req);
  if (token) {
    const s = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(hashToken(token));
    if (s && s.expires_at > now()) {
      const u = getUserById(s.user_id);
      if (u && u.status === 'active') req.user = u;
    }
  }
  next();
});

const requireUser = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Sign in required.' }));
const requireAdmin = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Sign in required.' });
  if (isNativeClient(req)) return res.status(403).json({ error: 'Admin tools are available on the web app only.' });
  return isAdminRole(roleFor(req.user.email)) ? next() : res.status(403).json({ error: 'Admin access required.' });
};
const requireOwner = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Sign in required.' });
  if (isNativeClient(req)) return res.status(403).json({ error: 'Admin tools are available on the web app only.' });
  return roleFor(req.user.email) === 'owner' ? next() : res.status(403).json({ error: 'Owner access required.' });
};

const json = express.json({ limit: '32kb' });
const signupLimit = rateLimiter({ windowMs: 60 * 60 * 1000, max: 5 });
const loginLimit = rateLimiter({ windowMs: 15 * 60 * 1000, max: 10 });
const identifyLimit = rateLimiter({ windowMs: 60 * 1000, max: 20 });

// ---------------------------------------------------------------------------
// Public endpoints
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'nativewatch' }));

app.get('/api/config', (req, res) => {
  const managed = db.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE provider = 'plantnet' AND active = 1").get().n > 0;
  res.json({
    plantnet: { active: managed || Boolean(config.envPlantnetKey), source: managed ? 'admin' : config.envPlantnetKey ? 'env' : 'none' },
    guest: { perDay: limits.guestPerDay, remaining: guestRemaining(clean(req.get('x-device-id'), 64), req.ip) },
    // Public client ids only (never secrets). A provider appears only when it is set up on the server.
    social: {
      google: config.googleClientIds.size ? { webClientId: [...config.googleClientIds][0], iosClientId: process.env.GOOGLE_IOS_CLIENT_ID || '' } : null,
      apple: config.appleClientIds.size ? { clientId: [...config.appleClientIds][0] } : null,
    },
    demoPin: config.demoPinEnabled,
  });
});

// The invasive list the app checks scans against. Public: anyone can read it.
app.get('/api/registry', (req, res) => {
  const county = resolveCounty(req.query.county);
  res.json({
    county,
    counties: listCounties(),
    revision: registryRevision(county),
    invasives: listSpecies({ county }),
    natives: listNatives(),
  });
});

/** Store a signed-in person's live scan, checked here against the admin-managed list. */
function saveScan(user, plantnet, q) {
  const results = Array.isArray(plantnet?.results) ? plantnet.results : [];
  const top = results[0];
  if (!top?.species?.scientificNameWithoutAuthor) return null;
  const sci = top.species.scientificNameWithoutAuthor;
  const county = resolveCounty(q.county);
  const invasive = matchInvasive(sci, county);
  const status = invasive ? 'invasive' : matchNative(sci) ? 'native' : 'unlisted';
  const num = (v, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const id = newId();
  db.prepare(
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
  if (!identifyLimit(req.ip)) return res.status(429).json({ error: 'Too many scans — wait a minute.' });
  const key = activePlantnetKey();
  if (!key) return res.status(503).json({ error: 'No Pl@ntNet key is configured.' });
  if (!req.body?.length) return res.status(400).json({ error: 'Send the photo as an image/* request body.' });
  const quota = checkScan({ user: req.user, deviceId: clean(req.get('x-device-id'), 64), ip: req.ip });
  if (!quota.ok) return res.status(quota.status).json({ error: quota.error });
  try {
    quota.commit();
    const form = new FormData();
    form.append('images', new Blob([req.body], { type: req.get('content-type') || 'image/jpeg' }), 'capture.jpg');
    form.append('organs', 'auto');
    const url = `${PLANTNET_ENDPOINT}?api-key=${encodeURIComponent(key.value)}&lang=en&nb-results=5&include-related-images=false`;
    const upstream = await fetch(url, { method: 'POST', body: form });
    if (key.id) {
      db.prepare('UPDATE api_keys SET last_used_at = ?, use_count = use_count + 1 WHERE id = ?').run(now(), key.id);
    }
    const body = await upstream.text();
    if (upstream.ok && req.user) {
      try {
        const data = JSON.parse(body);
        const saved = saveScan(req.user, data, req.query);
        if (saved) return res.json({ ...data, saved });
      } catch (err) {
        console.error('[scans] could not save scan:', err.message);
      }
    }
    res.status(upstream.status).type('application/json').send(body);
  } catch (err) {
    res.status(502).json({ error: `Pl@ntNet unreachable: ${err.message}` });
  }
});

// Contact form → emailed to the owner (reply-to the sender) with a confirmation to the sender.
const contactLimit = rateLimiter({ windowMs: 60 * 60 * 1000, max: 5 });
const CONTACT_TOPICS = new Set(['General question', 'Report a problem', 'Data correction', 'Partnership', 'Other']);
app.post('/api/contact', json, async (req, res) => {
  if (!contactLimit(req.ip)) return res.status(429).json({ error: 'Too many messages from this network. Try again later.' });
  if (clean(req.body?.website, 200)) return res.json({ ok: true }); // honeypot
  const name = clean(req.body?.name, 120);
  const email = clean(req.body?.email, 254).toLowerCase();
  const subject = clean(req.body?.subject, 60);
  const message = clean(req.body?.message, 4000);
  if (!name || !isEmail(email) || !CONTACT_TOPICS.has(subject) || message.length < 10) {
    return res.status(400).json({ error: 'Name, a valid email, a topic and a message (10+ characters) are required.' });
  }
  const c = { name, email, subject, message, created_at: now() };
  audit(null, 'contact.received', `${name} <${email}> — ${subject}`);
  await sendMail({ to: config.ownerEmail, replyTo: email, ...templates.contactToOwner(c) });
  await sendMail({ to: email, ...templates.contactReceived(c) });
  res.status(201).json({ ok: true });
});

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
app.post('/api/auth/login', json, async (req, res) => {
  const email = clean(req.body?.email, 254).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!loginLimit(`${req.ip}:${email}`)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
  const user = email ? getUserByEmail(email) : null;
  const ok = user && user.status === 'active' && (await verifyPassword(password, user.password_hash));
  if (!ok) return res.status(401).json({ error: 'Email or password is incorrect.' });
  const token = createSession(res, user);
  audit(user, 'auth.login');
  res.json(sessionBody(req, token, user));
});

app.post('/api/auth/logout', (req, res) => {
  const token = requestToken(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  setSessionCookie(res, '', 0);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => res.json({ user: publicUser(req.user) ?? null }));

// Self-service account: the email gets a setup link. The response never includes the link, so a request
// cannot be used to claim someone else's address.
app.post('/api/auth/signup', json, async (req, res) => {
  if (!signupLimit(req.ip)) return res.status(429).json({ error: 'Too many sign-ups from this network. Try again later.' });
  const name = clean(req.body?.name, 120);
  const email = clean(req.body?.email, 254).toLowerCase();
  if (!name || !isEmail(email)) return res.status(400).json({ error: 'Enter your name and a valid email address.' });
  if (req.body?.acceptedTerms !== true) return res.status(400).json({ error: 'Please accept the Terms of Use and Privacy Policy.' });
  const termsVersion = clean(req.body?.termsVersion, 40) || 'unknown';

  const existing = getUserByEmail(email);
  if (!existing) {
    const id = newId();
    db.prepare("INSERT INTO users (id, email, name, role, status, created_at) VALUES (?,?,?, 'member', 'invited', ?)").run(id, email, name, now());
    db.prepare('INSERT INTO legal_acceptance (user_id, version, accepted_at) VALUES (?,?,?)').run(id, termsVersion, now());
    audit(null, 'account.created', `${name} <${email}> terms ${termsVersion}`);
    const link = createSetupToken(id);
    await sendMail({ to: email, ...templates.accountSetup(name, link, config.inviteHours) });
  } else if (existing.status === 'active') {
    await sendMail({ to: email, ...templates.accountExists(existing.name) });
  } else if (existing.status === 'invited') {
    const link = createSetupToken(existing.id);
    await sendMail({ to: email, ...templates.accountSetup(existing.name, link, config.inviteHours) });
  }
  res.status(202).json({ ok: true });
});

// ---- Google / Apple sign-in ------------------------------------------------
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const appleKeys = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));
const socialLimit = rateLimiter({ windowMs: 15 * 60 * 1000, max: 30 });

/** Verify a provider's ID token (signature, issuer, audience, expiry). Returns { subject, email, name } or throws. */
async function verifySocialToken(provider, idToken) {
  const g = provider === 'google';
  const ids = g ? config.googleClientIds : config.appleClientIds;
  if (!ids.size) throw new Error('not-configured');
  const { payload } = await jwtVerify(idToken, g ? googleKeys : appleKeys, {
    issuer: g ? ['https://accounts.google.com', 'accounts.google.com'] : 'https://appleid.apple.com',
    audience: [...ids],
  });
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  return { subject: String(payload.sub), email: verified ? email : '', name: typeof payload.name === 'string' ? payload.name : '' };
}

app.post('/api/auth/social', json, async (req, res) => {
  if (!socialLimit(req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
  const provider = req.body?.provider;
  if (provider !== 'google' && provider !== 'apple') return res.status(400).json({ error: 'Unknown sign-in provider.' });
  let who;
  try {
    who = await verifySocialToken(provider, clean(req.body?.idToken, 4096));
  } catch (e) {
    const msg = e.message === 'not-configured' ? `${provider === 'google' ? 'Google' : 'Apple'} sign-in is not set up on this server.` : 'Could not verify your sign-in. Please try again.';
    return res.status(e.message === 'not-configured' ? 503 : 401).json({ error: msg });
  }
  let user = null;
  const linked = db.prepare('SELECT user_id FROM auth_identities WHERE provider = ? AND subject = ?').get(provider, who.subject);
  if (linked) user = getUserById(linked.user_id);
  if (!user && who.email) {
    user = getUserByEmail(who.email) ?? null;
    if (user && user.status === 'disabled') return res.status(403).json({ error: 'This account is disabled.' });
  }
  if (!user) {
    if (!who.email) return res.status(400).json({ error: 'Your account did not share a verified email address, so we cannot create an account.' });
    if (req.body?.acceptedTerms !== true) return res.status(409).json({ error: 'Please accept the Terms of Use and Privacy Policy.', needsTerms: true });
    const id = newId();
    const name = clean(req.body?.name, 120) || who.name || who.email.split('@')[0];
    db.prepare("INSERT INTO users (id, email, name, role, status, created_at) VALUES (?,?,?, 'member', 'active', ?)").run(id, who.email, name, now());
    db.prepare('INSERT INTO legal_acceptance (user_id, version, accepted_at) VALUES (?,?,?)').run(id, clean(req.body?.termsVersion, 40) || 'unknown', now());
    audit(null, 'account.created', `${provider} sign-in <${who.email}>`);
    user = getUserById(id);
  }
  if (user.status === 'invited') db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(user.id); // the provider proved the email
  db.prepare('INSERT OR IGNORE INTO auth_identities (provider, subject, user_id, created_at) VALUES (?,?,?,?)').run(provider, who.subject, user.id, now());
  const token = createSession(res, getUserById(user.id));
  audit(user, `auth.login.${provider}`);
  res.json(sessionBody(req, token, getUserById(user.id)));
});

// ---- Sponsor demo PIN (off unless DEMO_PIN_ENABLED=true) --------------------
const demoLimit = rateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });
app.post('/api/auth/demo', json, (req, res) => {
  if (!config.demoPinEnabled || isNativeClient(req)) return res.status(404).json({ error: 'Not found.' });
  if (!demoLimit(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
  const a = Buffer.from(createHash('sha256').update(String(req.body?.pin ?? '')).digest('hex'));
  const b = Buffer.from(createHash('sha256').update(config.demoPin).digest('hex'));
  if (!timingSafeEqual(a, b)) return res.status(401).json({ error: 'Incorrect PIN.' });
  let user = getUserByEmail(config.demoEmail);
  if (!user) {
    const id = newId();
    db.prepare("INSERT INTO users (id, email, name, role, status, created_at) VALUES (?,?,?, 'member', 'active', ?)").run(id, config.demoEmail, 'Sponsor Demo', now());
    user = getUserById(id);
  }
  const token = createSession(res, user, config.demoSessionHours);
  audit(user, 'auth.login.demo_pin');
  res.json(sessionBody(req, token, user));
});

// ---- Delete my account (required by the App Store and Google Play) ----------
app.delete('/api/auth/account', json, requireUser, async (req, res) => {
  const u = req.user;
  if (roleFor(u.email) === 'owner') return res.status(403).json({ error: 'The owner account cannot be deleted here.' });
  if (u.password_hash) {
    if (!(await verifyPassword(req.body?.password || '', u.password_hash))) return res.status(400).json({ error: 'Password is incorrect.' });
  } else if (req.body?.confirm !== 'DELETE') {
    return res.status(400).json({ error: 'Type DELETE to confirm.' });
  }
  // Foreign keys remove the person's sessions, tokens, scans, legal acceptances and linked sign-ins.
  db.prepare('DELETE FROM outbox WHERE to_addr = ?').run(u.email);
  db.prepare('DELETE FROM applications WHERE email = ?').run(u.email);
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  audit({ id: null, email: 'deleted-user' }, 'account.deleted', 'by the account holder');
  setSessionCookie(res, '', 0);
  res.json({ ok: true });
});

// Forgot password: emails a link that sets a new password. Always answers the same, so it cannot reveal who has an account.
const forgotLimit = rateLimiter({ windowMs: 60 * 60 * 1000, max: 5 });
app.post('/api/auth/forgot', json, async (req, res) => {
  if (!forgotLimit(req.ip)) return res.status(429).json({ error: 'Too many requests. Try again later.' });
  const email = clean(req.body?.email, 254).toLowerCase();
  const user = isEmail(email) ? getUserByEmail(email) : null;
  if (user && user.status !== 'disabled') {
    const link = createSetupToken(user.id);
    audit(user, 'auth.reset_requested');
    await sendMail({ to: email, ...templates.passwordReset(user.name, link, config.inviteHours) });
  }
  res.status(202).json({ ok: true });
});

app.get('/api/auth/invite', (req, res) => {
  const t = db.prepare("SELECT * FROM tokens WHERE token_hash = ? AND purpose = 'setup'").get(hashToken(req.query.token || ''));
  if (!t || t.used_at || t.expires_at < now()) return res.status(404).json({ error: 'This link is invalid or has expired.' });
  const u = getUserById(t.user_id);
  res.json({ email: u.email, name: u.name, role: roleFor(u.email) });
});

app.post('/api/auth/setup', json, async (req, res) => {
  const t = db.prepare("SELECT * FROM tokens WHERE token_hash = ? AND purpose = 'setup'").get(hashToken(req.body?.token || ''));
  if (!t || t.used_at || t.expires_at < now()) return res.status(400).json({ error: 'This link is invalid or has expired.' });
  const problem = validatePassword(req.body?.password);
  if (problem) return res.status(400).json({ error: problem });
  const hash = await hashPassword(req.body.password);
  db.prepare("UPDATE users SET password_hash = ?, status = 'active' WHERE id = ?").run(hash, t.user_id);
  db.prepare('UPDATE tokens SET used_at = ? WHERE token_hash = ?').run(now(), t.token_hash);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(t.user_id); // a reset signs out every old session
  const user = getUserById(t.user_id);
  const token = createSession(res, user);
  audit(user, 'auth.password_set');
  res.json(sessionBody(req, token, user));
});

app.post('/api/auth/password', json, requireUser, async (req, res) => {
  if (!(await verifyPassword(req.body?.current || '', req.user.password_hash))) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const problem = validatePassword(req.body?.next);
  if (problem) return res.status(400).json({ error: problem });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(req.body.next), req.user.id);
  // Sign out every other device; keep the one making this change.
  const keep = requestToken(req);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(req.user.id, keep ? hashToken(keep) : '');
  audit(req.user, 'auth.password_changed');
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Admins (env-listed) and owner: API keys, activity
// ---------------------------------------------------------------------------
const KEY_PROVIDERS = new Set(['plantnet']);

app.post('/api/admin/users/:id/reset', requireOwner, async (req, res) => {
  const u = getUserById(req.params.id);
  if (!u || u.status === 'disabled') return res.status(404).json({ error: 'User not found.' });
  await sendMail({ to: u.email, ...templates.passwordReset(u.name, createSetupToken(u.id), config.inviteHours) });
  audit(req.user, 'auth.reset_sent', u.email);
  res.json({ ok: true });
});

app.get('/api/admin/usage', requireAdmin, (_req, res) => res.json(appUsage()));

app.get('/api/admin/keys', requireAdmin, (_req, res) => {
  const rows = db
    .prepare('SELECT k.*, u.email AS created_by_email FROM api_keys k LEFT JOIN users u ON u.id = k.created_by ORDER BY k.created_at DESC')
    .all();
  res.json({ keys: rows.map(maskKey), envFallback: Boolean(config.envPlantnetKey) });
});

app.post('/api/admin/keys', json, requireAdmin, (req, res) => {
  const provider = clean(req.body?.provider || 'plantnet', 40);
  const label = clean(req.body?.label, 80);
  const value = clean(req.body?.value, 400);
  if (!KEY_PROVIDERS.has(provider)) return res.status(400).json({ error: 'Unsupported provider.' });
  if (!label || value.length < 8) return res.status(400).json({ error: 'A label and a full API key are required.' });
  const id = newId();
  const enc = encryptSecret(value);
  const activate = req.body?.activate !== false;
  db.exec('BEGIN');
  try {
    if (activate) db.prepare('UPDATE api_keys SET active = 0 WHERE provider = ?').run(provider);
    db.prepare('INSERT INTO api_keys (id, provider, label, ciphertext, iv, tag, last4, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(
      id, provider, label, enc.ciphertext, enc.iv, enc.tag, value.slice(-4), activate ? 1 : 0, req.user.id, now(),
    );
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  audit(req.user, 'key.added', `${provider} "${label}" ••••${value.slice(-4)}${activate ? ' (activated)' : ''}`);
  res.status(201).json({ ok: true });
});

app.post('/api/admin/keys/:id/activate', requireAdmin, (req, res) => {
  const k = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(req.params.id);
  if (!k) return res.status(404).json({ error: 'Key not found.' });
  db.exec('BEGIN');
  db.prepare('UPDATE api_keys SET active = 0 WHERE provider = ?').run(k.provider);
  db.prepare('UPDATE api_keys SET active = 1 WHERE id = ?').run(k.id);
  db.exec('COMMIT');
  audit(req.user, 'key.activated', `${k.provider} "${k.label}" ••••${k.last4}`);
  res.json({ ok: true });
});

app.post('/api/admin/keys/:id/deactivate', requireAdmin, (req, res) => {
  const k = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(req.params.id);
  if (!k) return res.status(404).json({ error: 'Key not found.' });
  db.prepare('UPDATE api_keys SET active = 0 WHERE id = ?').run(k.id);
  audit(req.user, 'key.deactivated', `${k.provider} "${k.label}" ••••${k.last4}`);
  res.json({ ok: true });
});

app.delete('/api/admin/keys/:id', requireAdmin, (req, res) => {
  const k = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(req.params.id);
  if (!k) return res.status(404).json({ error: 'Key not found.' });
  db.prepare('DELETE FROM api_keys WHERE id = ?').run(k.id);
  audit(req.user, 'key.deleted', `${k.provider} "${k.label}" ••••${k.last4}`);
  res.json({ ok: true });
});

app.get('/api/admin/audit', requireAdmin, (req, res) => {
  // Admins see key activity; the owner sees everything.
  const rows =
    roleFor(req.user.email) === 'owner'
      ? db.prepare('SELECT at, actor, action, detail FROM audit ORDER BY id DESC LIMIT 100').all()
      : db
          .prepare("SELECT at, actor, action, detail FROM audit WHERE action LIKE 'key.%' OR action LIKE 'species.%' ORDER BY id DESC LIMIT 100")
          .all();
  res.json({ events: rows });
});

app.get('/api/admin/outbox', requireOwner, (_req, res) => {
  const rows = db.prepare('SELECT id, at, to_addr AS "to", subject, delivered, error FROM outbox ORDER BY id DESC LIMIT 50').all();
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

app.get('/api/scans', requireUser, (req, res) => {
  const rows = db.prepare('SELECT * FROM scans WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').all(req.user.id);
  const total = db.prepare('SELECT COUNT(*) AS n FROM scans WHERE user_id = ?').get(req.user.id).n;
  res.json({ total, scans: rows.map(scanRow) });
});

// ---------------------------------------------------------------------------
// Admins: the invasive plant list and community scans
// ---------------------------------------------------------------------------
app.get('/api/admin/species', requireAdmin, (req, res) => {
  const county = resolveCounty(req.query.county);
  res.json({ county, counties: listCounties({ includeInactive: true }), revision: registryRevision(county), species: listSpecies({ county, includeInactive: true }) });
});

// ---- Counties ----
app.get('/api/admin/counties', requireAdmin, (_req, res) => res.json({ counties: listCounties({ includeInactive: true }) }));

app.post('/api/admin/counties', express.json({ limit: '8kb' }), requireAdmin, (req, res) => {
  const name = clean(req.body?.name, 80).replace(/\s+county$/i, '');
  const state = clean(req.body?.state, 2).toUpperCase();
  if (!name || !/^[A-Z]{2}$/.test(state)) return res.status(400).json({ error: 'Enter a county name and a two-letter state.' });
  const id = `${slugify(name)}-${state.toLowerCase()}`;
  if (db.prepare('SELECT 1 FROM counties WHERE id = ?').get(id)) return res.status(409).json({ error: `${name} County, ${state} already exists.` });
  const sort = db.prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM counties').get().n;
  db.prepare("INSERT INTO counties (id, name, state, active, list_status, note, sort) VALUES (?,?,?,1,'starter',?,?)").run(id, `${name} County`, state, clean(req.body?.note, 400), sort);
  audit(req.user, 'county.added', `${name} County, ${state}`);
  res.status(201).json({ counties: listCounties({ includeInactive: true }) });
});

app.put('/api/admin/counties/:id', express.json({ limit: '8kb' }), requireAdmin, (req, res) => {
  const c = db.prepare('SELECT * FROM counties WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'County not found.' });
  const active = req.body?.active === undefined ? c.active : req.body.active ? 1 : 0;
  const listStatus = ['verified', 'starter'].includes(req.body?.listStatus) ? req.body.listStatus : c.list_status;
  const eddmapsUrl = typeof req.body?.eddmapsUrl === 'string' ? (/^https:\/\//.test(req.body.eddmapsUrl.trim()) ? req.body.eddmapsUrl.trim() : null) : c.eddmaps_url;
  db.prepare('UPDATE counties SET active = ?, list_status = ?, eddmaps_url = ?, note = ? WHERE id = ?').run(active, listStatus, eddmapsUrl, clean(req.body?.note ?? c.note, 400), c.id);
  audit(req.user, 'county.updated', c.name);
  res.json({ counties: listCounties({ includeInactive: true }) });
});

// ---- Native plants ----
app.get('/api/admin/natives', requireAdmin, (_req, res) => res.json({ natives: listNatives({ includeInactive: true }) }));

function upsertNative(req, res, existing) {
  const parsed = parseNativeInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const t = now();
  const id = existing?.id ?? slugify(parsed.entry.scientificName);
  if (existing) {
    db.prepare('UPDATE native_plants SET details = ?, active = ?, updated_at = ?, updated_by = ? WHERE id = ?').run(JSON.stringify(parsed.entry), parsed.active ? 1 : 0, t, req.user.email, id);
  } else {
    if (db.prepare('SELECT 1 FROM native_plants WHERE id = ?').get(id)) return res.status(409).json({ error: `${parsed.entry.scientificName} is already on the native list.` });
    db.prepare('INSERT INTO native_plants (id, details, active, updated_at, updated_by) VALUES (?,?,?,?,?)').run(id, JSON.stringify(parsed.entry), parsed.active ? 1 : 0, t, req.user.email);
  }
  audit(req.user, existing ? 'native.updated' : 'native.added', `${parsed.entry.commonName} (${parsed.entry.scientificName})`);
  return res.status(existing ? 200 : 201).json({ native: nativeRowToEntry(db.prepare('SELECT * FROM native_plants WHERE id = ?').get(id)) });
}
app.post('/api/admin/natives', express.json({ limit: '16kb' }), requireAdmin, (req, res) => upsertNative(req, res, null));
app.put('/api/admin/natives/:id', express.json({ limit: '16kb' }), requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM native_plants WHERE id = ?').get(req.params.id);
  return existing ? upsertNative(req, res, existing) : res.status(404).json({ error: 'Native plant not found.' });
});
app.delete('/api/admin/natives/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM native_plants WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Native plant not found.' });
  db.prepare('DELETE FROM native_plants WHERE id = ?').run(existing.id);
  audit(req.user, 'native.deleted', JSON.parse(existing.details).commonName);
  res.json({ ok: true });
});

function upsertSpecies(req, res, existing) {
  const parsed = parseSpeciesInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const { entry, active } = parsed;
  const county = existing?.county_id ?? resolveCounty(req.query.county ?? req.body?.county);
  const clash = db.prepare('SELECT id FROM invasive_species WHERE county_id = ? AND scientific_name = ? COLLATE NOCASE').get(county, entry.scientificName);
  if (clash && clash.id !== existing?.id) return res.status(409).json({ error: `${entry.scientificName} is already on the list.` });

  const t = now();
  if (existing) {
    db.prepare(
      'UPDATE invasive_species SET scientific_name = ?, common_name = ?, tier = ?, details = ?, active = ?, updated_at = ?, updated_by = ? WHERE id = ?',
    ).run(entry.scientificName, entry.commonName, entry.tier, JSON.stringify(entry), active ? 1 : 0, t, req.user.email, existing.id);
    audit(req.user, 'species.updated', `${entry.commonName} (${entry.scientificName})${active ? '' : ' — inactive'}`);
    return res.json({ species: rowToEntry(db.prepare('SELECT * FROM invasive_species WHERE id = ?').get(existing.id)) });
  }
  let id = slugify(entry.scientificName) || newId();
  if (county !== DEFAULT_COUNTY) id = `${county}-${id}`;
  if (db.prepare('SELECT 1 FROM invasive_species WHERE id = ?').get(id)) id = `${id}-${newId().slice(0, 6)}`;
  db.prepare(
    'INSERT INTO invasive_species (id, county_id, scientific_name, common_name, tier, details, active, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)',
  ).run(id, county, entry.scientificName, entry.commonName, entry.tier, JSON.stringify(entry), active ? 1 : 0, t, t, req.user.email);
  audit(req.user, 'species.added', `${entry.commonName} (${entry.scientificName}), tier ${entry.tier}`);
  return res.status(201).json({ species: rowToEntry(db.prepare('SELECT * FROM invasive_species WHERE id = ?').get(id)) });
}

app.post('/api/admin/species', express.json({ limit: '64kb' }), requireAdmin, (req, res) => upsertSpecies(req, res, null));

// AI first draft for the species form. Nothing is saved here: the admin reviews, edits and saves it as a draft or approved.
app.get('/api/admin/llm', requireAdmin, (_req, res) => res.json(llmSpend()));
const draftLimit = rateLimiter({ windowMs: 60 * 1000, max: 6 });
app.post('/api/admin/species/draft', express.json({ limit: '4kb' }), requireAdmin, async (req, res) => {
  if (!draftLimit(req.user.id)) return res.status(429).json({ error: 'Slow down: wait a minute before drafting again.' });
  const scientificName = clean(req.body?.scientificName, 120);
  const commonName = clean(req.body?.commonName, 120);
  if (!/^[A-Za-z×-]+ [a-z×-]+/.test(scientificName)) return res.status(400).json({ error: 'Enter the scientific name first (Genus species).' });
  const county = listCounties({ includeInactive: true }).find((c) => c.id === resolveCounty(req.body?.county));
  try {
    const out = await draftSpecies({
      scientificName,
      commonName,
      county: county ? `${county.name}, ${county.state}` : 'Illinois',
      force: req.body?.regenerate === true,
    });
    if (!out.cached) audit(req.user, 'species.ai_draft', `${scientificName} ($${out.spend.usd} of $${out.spend.cap} this month)`);
    return res.json(out);
  } catch (e) {
    if (e instanceof LlmError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

app.put('/api/admin/species/:id', express.json({ limit: '64kb' }), requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM invasive_species WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Species not found.' });
  return upsertSpecies(req, res, existing);
});

app.delete('/api/admin/species/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM invasive_species WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Species not found.' });
  db.prepare('DELETE FROM invasive_species WHERE id = ?').run(existing.id);
  // Keep the timestamp moving so the revision changes even when the newest row was the one deleted.
  db.prepare('UPDATE invasive_species SET updated_at = ? WHERE id = (SELECT id FROM invasive_species WHERE county_id = ? ORDER BY updated_at DESC LIMIT 1)').run(now(), existing.county_id);
  audit(req.user, 'species.deleted', `${existing.common_name} (${existing.scientific_name})`);
  res.json({ ok: true });
});

app.get('/api/admin/scans', requireAdmin, (_req, res) => {
  const rows = db
    .prepare('SELECT s.*, u.name AS observer FROM scans s JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC LIMIT 100')
    .all();
  const counts = Object.fromEntries(
    db.prepare('SELECT registry_status AS status, COUNT(*) AS n FROM scans GROUP BY registry_status').all().map((r) => [r.status, r.n]),
  );
  res.json({ scans: rows.map(scanRow), counts: { invasive: counts.invasive ?? 0, native: counts.native ?? 0, unlisted: counts.unlisted ?? 0 } });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use('/api', (err, _req, res, _next) => {
  console.error('[api]', err);
  res.status(500).json({ error: 'Server error.' });
});

// ---------------------------------------------------------------------------
// Static front end
// ---------------------------------------------------------------------------
if (existsSync(config.distDir)) {
  app.use(express.static(config.distDir, { index: 'index.html' }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(config.distDir, 'index.html')));
}

// ---------------------------------------------------------------------------
// Owner bootstrap — links OWNER_EMAIL to the owner credentials.
// ---------------------------------------------------------------------------
async function bootstrapOwner() {
  let owner = db.prepare("SELECT * FROM users WHERE role = 'owner'").get();
  if (!owner) {
    const id = newId();
    db.prepare("INSERT INTO users (id, email, name, role, status, created_at) VALUES (?,?,?, 'owner', 'invited', ?)").run(id, config.ownerEmail, config.ownerName, now());
    owner = getUserById(id);
    audit(null, 'owner.created', config.ownerEmail);
  } else if (owner.email !== config.ownerEmail) {
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(config.ownerEmail, owner.id);
    audit(null, 'owner.email_changed', `${owner.email} → ${config.ownerEmail}`);
    owner = getUserById(owner.id);
  }
  // OWNER_NAME in .env is the owner's display name; apply edits to it on every start.
  if (process.env.OWNER_NAME && owner.name !== config.ownerName) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(config.ownerName, owner.id);
    audit(null, 'owner.name_changed', `${owner.name} → ${config.ownerName}`);
    owner = getUserById(owner.id);
  }

  if (!owner.password_hash && config.ownerInitialPassword) {
    const problem = validatePassword(config.ownerInitialPassword);
    if (problem) throw new Error(`OWNER_PASSWORD: ${problem}`);
    db.prepare("UPDATE users SET password_hash = ?, status = 'active' WHERE id = ?").run(await hashPassword(config.ownerInitialPassword), owner.id);
    audit(null, 'owner.password_from_env');
    console.log(`[owner] ${owner.email} activated with OWNER_PASSWORD. Remove it from the environment now.`);
    return;
  }

  if (!owner.password_hash) {
    const pending = db
      .prepare("SELECT 1 FROM tokens WHERE user_id = ? AND purpose = 'setup' AND used_at IS NULL AND expires_at > ?")
      .get(owner.id, now());
    if (!pending) {
      const link = createSetupToken(owner.id);
      await sendMail({ to: owner.email, ...templates.ownerSetup(link, config.inviteHours) });
      console.log(`[owner] Setup link for ${owner.email}:\n  ${link}`);
    } else {
      console.log(`[owner] ${owner.email} has an unused setup link (check that inbox or the server log).`);
    }
  }
}

purgeOldCounters();
setInterval(purgeOldCounters, 6 * 36e5).unref();
await bootstrapOwner();
console.log(`[admin] Admin access: owner ${config.ownerEmail}${config.adminEmails.size ? `, plus ${[...config.adminEmails].join(', ')}` : ' (ADMIN_EMAILS is empty)'}`);
app.listen(config.port, () => {
  console.log(`Bioglow NativeWatch server on ${config.appUrl} (port ${config.port}) — email ${emailConfigured() ? 'via SMTP' : 'to console (SMTP not set)'}`);
});
