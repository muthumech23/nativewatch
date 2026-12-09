import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';
import { db } from './db.js';

const scryptAsync = promisify(scrypt);

// ---- Passwords (scrypt) -------------------------------------------------------
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, saltHex, keyHex] = stored.split('$');
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Password must be at least 10 characters.';
  if (pw.length > 200) return 'Password is too long.';
  return null;
}

// ---- Opaque tokens (sessions, invite links) ----------------------------------
export const randomToken = () => randomBytes(32).toString('base64url');
export const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');

// ---- API key encryption at rest (AES-256-GCM) --------------------------------
const encKey = createHash('sha256').update(config.encryptionSecret).digest();

export function encryptSecret(plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

export function decryptSecret({ ciphertext, iv, tag }) {
  const decipher = createDecipheriv('aes-256-gcm', encKey, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

// ---- Fixed-window rate limiter, stored in Postgres -------------------------------
// Shared by every server instance and kept across restarts and deploys. Each check is one atomic statement: it starts
// a new window when the old one has ended, otherwise adds one, and returns the count.
export function rateLimiter({ name, windowMs, max }) {
  const secs = windowMs / 1000;
  return async (who) => {
    const key = `${name}:${createHash('sha256').update(String(who)).digest('hex').slice(0, 32)}`;
    const row = await db
      .prepare(
        `INSERT INTO rate_limits (key, window_start, count) VALUES (?, now(), 1)
         ON CONFLICT (key) DO UPDATE SET
           count        = CASE WHEN rate_limits.window_start <= now() - make_interval(secs => ?) THEN 1 ELSE rate_limits.count + 1 END,
           window_start = CASE WHEN rate_limits.window_start <= now() - make_interval(secs => ?) THEN now() ELSE rate_limits.window_start END
         RETURNING count`,
      )
      .get(key, secs, secs);
    return row.count <= max;
  };
}

/** Forget finished windows. The longest limiter window is one hour, so anything older than a day is done. */
export async function purgeRateLimits() {
  await db.prepare("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'").run();
}

export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const clean = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
