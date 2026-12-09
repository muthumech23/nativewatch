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

export async function appUsage(day = today()) {
  const r = (await db.prepare('SELECT guest, member FROM plantnet_usage WHERE day = ?').get(day)) ?? { guest: 0, member: 0 };
  return { day, guest: r.guest, member: r.member, total: r.guest + r.member, ...limits };
}

class QuotaFull extends Error {}

/**
 * Reserve one scan before it goes to Pl@ntNet. Returns { ok: true, refund } or { ok: false, status, error }.
 * Every counter is taken with a single conditional "add one if still under the limit" statement inside one transaction,
 * so simultaneous scans can never go past a limit, and if any counter is full none of them is taken.
 * Call refund() when Pl@ntNet didn't process the photo (network error, timeout, 5xx), so the person isn't charged.
 */
export async function reserveScan({ user, deviceId, ip }) {
  const day = today();
  const who = user ? `u:${user.id}` : `d:${hash(deviceId || `ip:${ip}`)}`;
  const ipKey = `i:${hash(ip)}`;
  const role = user ? 'member' : 'guest';
  const taken = [];
  try {
    await db.tx(async (t) => {
      const take = async (key, kind, max, error) => {
        const row = await t
          .prepare(
            'INSERT INTO scan_quota (day, key, kind, count) VALUES (?,?,?,1) ON CONFLICT (day, key, kind) DO UPDATE SET count = scan_quota.count + 1 WHERE scan_quota.count < ? RETURNING count',
          )
          .get(day, key, kind, max);
        if (!row) throw new QuotaFull(error);
        taken.push([key, kind]);
      };
      // The app-wide total (and, for guests, their share of it) first, so the message names the real reason.
      const app = await t
        .prepare(
          `INSERT INTO plantnet_usage (day, ${role}) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET ${role} = plantnet_usage.${role} + 1
           WHERE plantnet_usage.guest + plantnet_usage.member < ? ${user ? '' : 'AND plantnet_usage.guest < ?'} RETURNING day`,
        )
        .get(day, limits.appPerDay, ...(user ? [] : [limits.guestShare]));
      if (!app) {
        const usage = await appUsage(day);
        throw new QuotaFull(
          usage.total >= limits.appPerDay
            ? 'Today’s plant identification limit has been reached for the whole app. Please try again tomorrow.'
            : 'Guest scans are full for today. Sign in to keep scanning, or try again tomorrow.',
        );
      }
      if (user) {
        await take(who, 'member', limits.memberPerDay, `You have reached today’s limit of ${limits.memberPerDay} scans. Please try again tomorrow.`);
      } else {
        await take(who, 'guest', limits.guestPerDay, `Daily guest scan limit reached (${limits.guestPerDay} per day). Sign in to keep scanning.`);
        await take(ipKey, 'guest-ip', limits.guestPerIpPerDay, 'Too many guest scans from this network today. Sign in to keep scanning.');
      }
    });
  } catch (err) {
    if (err instanceof QuotaFull) return { ok: false, status: 429, error: err.message };
    throw err;
  }
  return {
    ok: true,
    async refund() {
      await db.tx(async (t) => {
        for (const [key, kind] of taken) {
          await t.prepare('UPDATE scan_quota SET count = GREATEST(count - 1, 0) WHERE day = ? AND key = ? AND kind = ?').run(day, key, kind);
        }
        await t.prepare(`UPDATE plantnet_usage SET ${role} = GREATEST(${role} - 1, 0) WHERE day = ?`).run(day);
      });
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
