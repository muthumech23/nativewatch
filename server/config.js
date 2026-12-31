// Server configuration — every value can be overridden with an environment variable.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const env = process.env;
const DATA_DIR = path.resolve(env.DATA_DIR || 'data');
if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });

const production = env.NODE_ENV === 'production';

/** Secret used to encrypt stored API keys (AES-256-GCM). Required in production. */
function loadEncryptionSecret() {
  if (env.KEY_ENCRYPTION_SECRET && env.KEY_ENCRYPTION_SECRET.length >= 32) return env.KEY_ENCRYPTION_SECRET;
  if (production) {
    throw new Error('KEY_ENCRYPTION_SECRET (32+ characters) must be set in production.');
  }
  const file = path.join(DATA_DIR, '.dev-encryption-secret');
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  console.warn('[config] KEY_ENCRYPTION_SECRET not set — using a generated development secret in', file);
  return readFileSync(file, 'utf8').trim();
}

/** Owner address. Required in production so nobody inherits an account by default. */
function loadOwnerEmail() {
  const e = (env.OWNER_EMAIL || '').trim().toLowerCase();
  if (e) return e;
  if (production) throw new Error('OWNER_EMAIL must be set in production.');
  console.warn('[config] OWNER_EMAIL not set — using owner@example.invalid (development only).');
  return 'owner@example.invalid';
}

if (env.DEMO_PIN_ENABLED === 'true' && (env.DEMO_PIN || '').length < 6) {
  console.warn('[config] DEMO_PIN_ENABLED is true but DEMO_PIN is shorter than 6 characters — demo access stays OFF.');
}
if (env.DEMO_PIN_ENABLED === 'true' && production) {
  console.warn('[config] !!! DEMO PIN LOGIN IS ENABLED IN PRODUCTION. Turn it off after the sponsor demo (DEMO_PIN_ENABLED=false).');
}

/** In production a missing Supabase setting would only show up later as confusing sign-in errors, so stop at startup. */
if (production) {
  const missing = ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing required settings in production: ${missing.join(', ')}`);
  if (!/^https:\/\//.test(env.APP_URL || '')) console.warn('[config] APP_URL should be your public https address.');
}

export const config = {
  production,
  port: Number(env.PORT || 8787),
  appUrl: (env.APP_URL || `http://localhost:${env.PORT || 8787}`).replace(/\/$/, ''),
  dataDir: DATA_DIR,
  distDir: path.resolve(env.DIST_DIR || 'dist'),

  /** The owner account (signs up like anyone else, then has full admin access because the address matches). */
  ownerEmail: loadOwnerEmail(),
  ownerName: env.OWNER_NAME || 'NativeWatch Owner',
  /**
   * Admin access, set in .env: a comma-separated list of account emails. Anyone who signs in with one of
   * these addresses gets the Admin console; everyone else gets the normal app. The owner is always included.
   */
  adminEmails: new Set(
    (env.ADMIN_EMAILS || '')
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  ),

  encryptionSecret: loadEncryptionSecret(),
  /** Fallback Pl@ntNet key used when no admin-managed key is active. */
  envPlantnetKey: (env.PLANTNET_API_KEY || env.VITE_PLANTNET_API_KEY || '').trim(),

  /** Optional: lets admins draft species details with Claude. Drafts are never public until an admin approves them. */
  anthropicKey: (env.ANTHROPIC_API_KEY || '').trim(),
  llmModel: env.LLM_MODEL || 'claude-haiku-5-5',
  /** Hard stop for the calendar month, in US dollars. */
  llmMonthlyUsdCap: Number(env.LLM_MONTHLY_USD_CAP || 5),

  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true' || Number(env.SMTP_PORT) === 465,
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || env.SMTP_USER || 'Bioglow NativeWatch <no-reply@localhost>',
  },

  /**
   * Origins allowed to call the API from another origin: the native app shells (Capacitor). Add more with CORS_ORIGINS
   * (comma-separated). The web app is same-origin and needs none.
   */
  corsOrigins: new Set([
    'capacitor://localhost', // iOS
    'https://localhost', // Android (production scheme)
    'http://localhost', // Android (development scheme)
    ...(env.CORS_ORIGINS || '').split(/[\s,]+/).filter(Boolean),
  ]),

  /**
   * Supabase: the database (DATABASE_URL) and sign-in. The app gets the URL and anon key at build time; the server
   * verifies the access tokens people send and uses the service role key only for admin actions (delete a user, demo login).
   */
  databaseUrl: env.DATABASE_URL || '',
  supabaseUrl: (env.SUPABASE_URL || '').replace(/\/$/, ''),
  supabaseAnonKey: env.SUPABASE_ANON_KEY || '',
  supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
  /** Optional: the project's legacy HS256 JWT secret. Without it, tokens are verified against the project's published signing keys. */
  supabaseJwtSecret: env.SUPABASE_JWT_SECRET || '',

  /** Optional: lets account deletion revoke Sign in with Apple. The key is the text of the .p8 file; \n works for line breaks. */
  apple: {
    teamId: (env.APPLE_TEAM_ID || '').trim(),
    keyId: (env.APPLE_KEY_ID || '').trim(),
    privateKey: (env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim(),
  },

  /** Sponsor-demo shortcut: a PIN that signs in as a short-lived demo admin. Off unless DEMO_PIN_ENABLED=true. */
  demoPinEnabled: env.DEMO_PIN_ENABLED === 'true' && (env.DEMO_PIN || '').length >= 6,
  demoPin: env.DEMO_PIN || '',
  demoEmail: (env.DEMO_ADMIN_EMAIL || 'demo-admin@nativewatch.invalid').trim().toLowerCase(),
  demoSessionHours: 2,
};
