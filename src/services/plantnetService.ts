import { getCountyId } from '../data/lakeCountyDatabase';
import type { GeoPoint, IdentifyResult, PlantNetMatch } from '../types';
import { FIELD_SPECIMENS, getSpecimen } from '../data/specimens';
import { getRegistry } from '../data/lakeCountyDatabase';
import { adminApi, identifyViaServer, serverAvailable } from './adminApi';

/**
 * Pl@ntNet identification service.
 *
 * POSTs an image to https://my-api.plantnet.org/v2/identify/all with the
 * PLANTNET_API_KEY. Order of preference:
 *   1. The NativeWatch server proxy (/api/identify), using the key admins manage in the
 *      admin console — the key never reaches the phone.
 *   2. A build-time env var VITE_PLANTNET_API_KEY (bundled into the app — avoid in production).
 *   3. A key pasted in the Guide tab (stored only in this browser). With no key — or if the API cannot
 * be reached from the current host — the service falls back to a clearly
 * labelled offline demo result so the rest of the pipeline can be tested.
 *
 * Steps 2 and 3 and every demo result are development-only. Store and web builds use the server only, and a scan that
 * can't be identified shows an error: people act on these results, so the app never makes one up.
 */

/** Development builds (npm run dev), or a build made with VITE_DEMO_MODE=true for a self-contained preview. */
export const DEMO_FALLBACK = import.meta.env.DEV || import.meta.env.VITE_DEMO_MODE === 'true';

const OFFLINE_MESSAGE = 'Couldn’t reach the plant identification service. Check your connection and try again.';

export const PLANTNET_ENDPOINT = 'https://my-api.plantnet.org/v2/identify/all';
const KEY_STORAGE = 'ir96.plantnetKey';

interface PlantNetApiResult {
  score: number;
  species: {
    scientificNameWithoutAuthor: string;
    commonNames?: string[];
    family?: { scientificNameWithoutAuthor?: string };
  };
}

interface PlantNetApiResponse {
  results?: PlantNetApiResult[];
  /** Added by the NativeWatch server when it saved the scan to the signed-in account. */
  saved?: IdentifyResult['saved'];
}

function envKey(): string {
  const env = import.meta.env as Record<string, string | undefined>;
  // Only VITE_-prefixed vars are bundled; PLANTNET_API_KEY stays on the server.
  return (env.VITE_PLANTNET_API_KEY || '').trim();
}

export function getApiKey(): string {
  const fromEnv = envKey();
  if (fromEnv) return fromEnv;
  try {
    return (localStorage.getItem(KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function getKeySource(): 'env' | 'local' | 'none' {
  if (envKey()) return 'env';
  try {
    if ((localStorage.getItem(KEY_STORAGE) || '').trim()) return 'local';
  } catch {
    /* storage unavailable */
  }
  return 'none';
}

export function setApiKey(key: string): void {
  try {
    if (key.trim()) localStorage.setItem(KEY_STORAGE, key.trim());
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    /* storage unavailable */
  }
}

function toMatch(r: PlantNetApiResult): PlantNetMatch {
  return {
    scientificName: r.species.scientificNameWithoutAuthor,
    commonName: r.species.commonNames?.[0] ?? r.species.scientificNameWithoutAuthor,
    family: r.species.family?.scientificNameWithoutAuthor,
    score: r.score,
  };
}

async function callPlantNet(image: Blob, apiKey: string, signal?: AbortSignal): Promise<IdentifyResult> {
  const form = new FormData();
  form.append('images', image, 'capture.jpg');
  form.append('organs', 'auto');
  const url = `${PLANTNET_ENDPOINT}?api-key=${encodeURIComponent(apiKey)}&lang=en&nb-results=5&include-related-images=false`;
  const res = await fetch(url, { method: 'POST', body: form, signal });
  return parseResponse(res, 'live');
}

async function parseResponse(res: Response, mode: 'live'): Promise<IdentifyResult> {
  if (res.status === 404) {
    throw new Error('Pl@ntNet found no plant match in this photo');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new Error(typeof body.error === 'string' && body.error ? body.error : `Plant identification failed (HTTP ${res.status}). Try again.`);
  }
  const data = (await res.json()) as PlantNetApiResponse;
  const results = (data.results ?? []).map(toMatch);
  if (!results.length) throw new Error('Pl@ntNet returned no candidates');
  return { mode, best: results[0], alternatives: results.slice(1, 4), ...(data.saved ? { saved: data.saved } : {}) };
}

/** Small deterministic hash so a given photo always yields the same demo result. */
async function hashBlob(blob: Blob): Promise<number> {
  const buf = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
  let h = 2166136261;
  for (let i = 0; i < buf.length; i += 1) {
    h ^= buf[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) + blob.size;
}

async function simulateForUpload(image: Blob, reason: string): Promise<IdentifyResult> {
  const h = await hashBlob(image);
  // Pool: the four field specimens plus a few registry species.
  const pool: PlantNetMatch[] = [
    ...FIELD_SPECIMENS.map((s) => s.best),
    ...getRegistry().invasives.filter((e) =>
      ['lonicera-maackii', 'celastrus-orbiculatus', 'dipsacus-fullonum'].includes(e.id),
    ).map((e) => ({ scientificName: e.scientificName, commonName: e.commonName, family: e.family, score: 0.8 })),
  ];
  const pick = pool[h % pool.length];
  const score = 0.62 + ((h >> 4) % 33) / 100; // 0.62 – 0.94
  const alts = pool.filter((p) => p !== pick).slice(0, 2).map((p, i) => ({ ...p, score: (0.05 - i * 0.02) }));
  return { mode: 'demo', reason, best: { ...pick, score }, alternatives: alts };
}

/** A daily or per-minute scan limit was reached. Shown to the person as-is. */
export class ScanLimitError extends Error {}

export interface IdentifyOptions {
  image?: Blob;
  specimenId?: string;
  /** Recorded with the scan when the server saves it to a signed-in account. */
  location?: GeoPoint;
  signal?: AbortSignal;
}

export async function identifyPlant({ image, specimenId, location, signal }: IdentifyOptions): Promise<IdentifyResult> {
  const specimen = getSpecimen(specimenId);
  if (specimen) {
    // Field test specimens are illustrations, so they always use the
    // reference response captured for that species.
    await delay(900, signal);
    return {
      mode: 'demo',
      reason: 'Field test specimen — reference Pl@ntNet response',
      best: specimen.best,
      alternatives: specimen.alternatives,
    };
  }
  if (!image) throw new Error('No image supplied');

  // 1. Server proxy with an admin-managed key.
  const online = await serverAvailable();
  if (!online && !DEMO_FALLBACK) throw new Error(OFFLINE_MESSAGE);
  if (online) {
    const cfg = await adminApi.config().catch(() => null);
    if (!cfg && !DEMO_FALLBACK) throw new Error(OFFLINE_MESSAGE);
    if (cfg && !cfg.plantnet.active && !DEMO_FALLBACK) throw new Error('Plant identification isn’t set up on the server yet. Please try again later.');
    if (cfg?.plantnet.active) {
      try {
        const where = location ? { lat: location.lat, lng: location.lng, site: location.label, county: getCountyId() } : undefined;
        const res = await identifyViaServer(image, where, signal);
        if (res.status === 429) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new ScanLimitError(body.error || 'Too many scans — wait a minute.');
        }
        if (res.status !== 503 || !DEMO_FALLBACK) return await parseResponse(res, 'live');
      } catch (err) {
        if (signal?.aborted || err instanceof ScanLimitError) throw err;
        // Only fall back to a demo result when the server itself can't be reached. A Pl@ntNet or server error is shown
        // to the person (and admins) instead of being hidden behind a fake result.
        if (err instanceof TypeError) {
          if (!DEMO_FALLBACK) throw new Error(OFFLINE_MESSAGE);
          return simulateForUpload(image, 'Could not reach the NativeWatch server — offline demo result');
        }
        throw err;
      }
    }
  }

  // 2/3. Direct call with a locally configured key.
  const key = getApiKey();
  if (!key) {
    await delay(1100, signal);
    return simulateForUpload(image, 'No PLANTNET_API_KEY configured — offline demo result');
  }
  try {
    return await callPlantNet(image, key, signal);
  } catch (err) {
    if (signal?.aborted) throw err;
    const msg = err instanceof Error ? err.message : 'request failed';
    if (msg.startsWith('Pl@ntNet found no plant')) throw err;
    return simulateForUpload(image, `Pl@ntNet unreachable from this host (${msg}) — offline demo result`);
  }
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}
