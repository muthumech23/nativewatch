// Daily scan limits. Counters live in SQLite (they survive restarts) and are purged after a few days.
import { createHash } from 'node:crypto';
import { db } from './db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS scan_quota (
  day    TEXT NOT NULL,
  key    TEXT NOT NULL,
  kind   TEXT NOT NULL,
  count  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, key, kind)
);
CREATE TABLE IF NOT EXISTS plantnet_usage (
  day    TEXT PRIMARY KEY,
  guest  INTEGER NOT NULL DEFAULT 0,
  member INTEGER NOT NULL DEFAULT 0
);
`);

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
export const limits = {
  /** Free scans per guest device per UTC day. */
  guestPerDay: num(process.env.GUEST_SCANS_PER_DAY, 10),
  /** Safety net per network address (a school or library shares one address, so this is generous). */
  guestPerIpPerDay: num(process.env.GUEST_SCANS_PER_IP_PER_DAY, 60),
  /** Fair-use cap for signed-in members per day. */
  memberPerDay: num(process.env.MEMBER_SCANS_PER_DAY, 100),
  /** Pl@ntNet's free plan: 500 identifications a day for the whole app. */
  appPerDay: num(process.env.PLANTNET_DAILY_LIMIT, 500),
  /** Part of the daily total guests may use, so signed-in members can always scan. */
  guestShare: num(process.env.PLANTNET_GUEST_SHARE, 300),
};

export const today = () => new Date().toISOString().slice(0, 10);
const hash = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 32);

function getCount(day, key, kind) {
  return db.prepare('SELECT count FROM scan_quota WHERE day = ? AND key = ? AND kind = ?').get(day, key, kind)?.count ?? 0;
}
function bump(day, key, kind) {
  db.prepare(
    'INSERT INTO scan_quota (day, key, kind, count) VALUES (?,?,?,1) ON CONFLICT(day, key, kind) DO UPDATE SET count = count + 1',
  ).run(day, key, kind);
}

export function appUsage(day = today()) {
  const r = db.prepare('SELECT guest, member FROM plantnet_usage WHERE day = ?').get(day) ?? { guest: 0, member: 0 };
  return { day, guest: r.guest, member: r.member, total: r.guest + r.member, ...limits };
}

/**
 * Decide whether a scan may go to Pl@ntNet. Returns { ok: true, commit } or { ok: false, status, error }.
 * Call commit() once the request has actually been sent upstream.
 */
export function checkScan({ user, deviceId, ip }) {
  const day = today();
  const usage = appUsage(day);
  if (usage.total >= limits.appPerDay) {
    return { ok: false, status: 429, error: 'Today’s plant identification limit has been reached for the whole app. Please try again tomorrow.' };
  }
  const who = user ? `u:${user.id}` : `d:${hash(deviceId || `ip:${ip}`)}`;
  const ipKey = `i:${hash(ip)}`;
  if (user) {
    if (getCount(day, who, 'member') >= limits.memberPerDay) {
      return { ok: false, status: 429, error: `You have reached today’s limit of ${limits.memberPerDay} scans. Please try again tomorrow.` };
    }
  } else {
    if (getCount(day, who, 'guest') >= limits.guestPerDay) {
      return { ok: false, status: 429, error: `Daily guest scan limit reached (${limits.guestPerDay} per day). Sign in to keep scanning.` };
    }
    if (getCount(day, ipKey, 'guest-ip') >= limits.guestPerIpPerDay) {
      return { ok: false, status: 429, error: 'Too many guest scans from this network today. Sign in to keep scanning.' };
    }
    if (usage.guest >= limits.guestShare) {
      return { ok: false, status: 429, error: 'Guest scans are full for today. Sign in to keep scanning, or try again tomorrow.' };
    }
  }
  return {
    ok: true,
    commit() {
      if (user) bump(day, who, 'member');
      else {
        bump(day, who, 'guest');
        bump(day, ipKey, 'guest-ip');
      }
      db.prepare(
        `INSERT INTO plantnet_usage (day, ${user ? 'member' : 'guest'}) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET ${user ? 'member' : 'guest'} = ${user ? 'member' : 'guest'} + 1`,
      ).run(day);
    },
  };
}

/** What a guest device has left today (for the app to show "7 of 10 free scans left"). */
export function guestRemaining(deviceId, ip) {
  const key = `d:${hash(deviceId || `ip:${ip}`)}`;
  return Math.max(0, limits.guestPerDay - getCount(today(), key, 'guest'));
}

export function purgeOldCounters() {
  const cutoff = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
  db.prepare('DELETE FROM scan_quota WHERE day < ?').run(cutoff);
  db.prepare('DELETE FROM plantnet_usage WHERE day < ?').run(new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10));
}
