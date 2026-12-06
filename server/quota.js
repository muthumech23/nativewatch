// Daily scan limits. Counters live in the database (they survive restarts) and are purged after a few days.
import { createHash } from 'node:crypto';
import { db } from './db.js';

// Tables scan_quota and plantnet_usage live in supabase/migrations/0001_init.sql.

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

async function getCount(day, key, kind) {
  return (await db.prepare('SELECT count FROM scan_quota WHERE day = ? AND key = ? AND kind = ?').get(day, key, kind))?.count ?? 0;
}
async function bump(day, key, kind) {
  await db.prepare(
    'INSERT INTO scan_quota (day, key, kind, count) VALUES (?,?,?,1) ON CONFLICT(day, key, kind) DO UPDATE SET count = scan_quota.count + 1',
  ).run(day, key, kind);
}

export async function appUsage(day = today()) {
  const r = (await db.prepare('SELECT guest, member FROM plantnet_usage WHERE day = ?').get(day)) ?? { guest: 0, member: 0 };
  return { day, guest: r.guest, member: r.member, total: r.guest + r.member, ...limits };
}

/**
 * Decide whether a scan may go to Pl@ntNet. Returns { ok: true, commit } or { ok: false, status, error }.
 * Call commit() once the request has actually been sent upstream.
 */
export async function checkScan({ user, deviceId, ip }) {
  const day = today();
  const usage = await appUsage(day);
  if (usage.total >= limits.appPerDay) {
    return { ok: false, status: 429, error: 'Today’s plant identification limit has been reached for the whole app. Please try again tomorrow.' };
  }
  const who = user ? `u:${user.id}` : `d:${hash(deviceId || `ip:${ip}`)}`;
  const ipKey = `i:${hash(ip)}`;
  if (user) {
    if ((await getCount(day, who, 'member')) >= limits.memberPerDay) {
      return { ok: false, status: 429, error: `You have reached today’s limit of ${limits.memberPerDay} scans. Please try again tomorrow.` };
    }
  } else {
    if ((await getCount(day, who, 'guest')) >= limits.guestPerDay) {
      return { ok: false, status: 429, error: `Daily guest scan limit reached (${limits.guestPerDay} per day). Sign in to keep scanning.` };
    }
    if ((await getCount(day, ipKey, 'guest-ip')) >= limits.guestPerIpPerDay) {
      return { ok: false, status: 429, error: 'Too many guest scans from this network today. Sign in to keep scanning.' };
    }
    if (usage.guest >= limits.guestShare) {
      return { ok: false, status: 429, error: 'Guest scans are full for today. Sign in to keep scanning, or try again tomorrow.' };
    }
  }
  return {
    ok: true,
    async commit() {
      if (user) await bump(day, who, 'member');
      else {
        await bump(day, who, 'guest');
        await bump(day, ipKey, 'guest-ip');
      }
      await db.prepare(
        `INSERT INTO plantnet_usage (day, ${user ? 'member' : 'guest'}) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET ${user ? 'member' : 'guest'} = plantnet_usage.${user ? 'member' : 'guest'} + 1`,
      ).run(day);
    },
  };
}

/** What a guest device has left today (for the app to show "7 of 10 free scans left"). */
export async function guestRemaining(deviceId, ip) {
  const key = `d:${hash(deviceId || `ip:${ip}`)}`;
  return Math.max(0, limits.guestPerDay - (await getCount(today(), key, 'guest')));
}

export async function purgeOldCounters() {
  const cutoff = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
  await db.prepare('DELETE FROM scan_quota WHERE day < ?').run(cutoff);
  await db.prepare('DELETE FROM plantnet_usage WHERE day < ?').run(new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10));
}
