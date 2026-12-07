import { useSyncExternalStore } from 'react';
import type { County, InvasiveEntry, NativePlant, RegistryCheck } from '../types';
import seed from '../../shared/lake-county-registry.json';

/**
 * Lake County, IL invasive plant list.
 *
 * Admins manage the live list in the Admin page; the server stores it and serves it at /api/registry.
 * shared/lake-county-registry.json is the starting list: the server seeds its database from it on first start,
 * and the app uses it when the server can't be reached. It is a field reference, not a legal list — confirm
 * treatment plans with the Lake County Forest Preserves or a licensed applicator before using herbicide.
 */

export const REGISTRY_META = {
  name: seed.meta.name,
  region: seed.meta.region,
  compiledFrom: seed.meta.compiledFrom,
};

export const TIER_LABEL: Record<1 | 2 | 3, string> = {
  1: 'TIER 1 — PRIORITY ERADICATION',
  2: 'TIER 2 — CONTAIN & REMOVE',
  3: 'TIER 3 — MONITOR & REPLACE',
};

import extras from '../../shared/seed-extras.json';

const bundledInvasives = (seed.invasives as unknown as InvasiveEntry[]).map((e) => ({
  ...e,
  ...((extras.invasives as Record<string, Partial<InvasiveEntry>>)[e.id] ?? {}),
}));
const bundledNatives: Record<string, NativePlant> = Object.fromEntries(
  Object.values(seed.natives as unknown as Record<string, NativePlant>).map((n) => [
    n.id,
    { ...n, maintenance: (extras.natives as Record<string, string>)[n.id] ?? '' },
  ]),
);

export const DEFAULT_COUNTY_ID = 'lake-il';
const COUNTY_KEY = 'nw.county';
const BUNDLED_COUNTIES: County[] = [
  { id: 'lake-il', name: 'Lake County', state: 'IL', active: true, listStatus: 'verified', eddmapsUrl: null, note: '' },
  { id: 'cook-il', name: 'Cook County', state: 'IL', active: true, listStatus: 'starter', eddmapsUrl: null, note: '' },
];

function savedCounty(): string {
  try {
    return localStorage.getItem(COUNTY_KEY) || DEFAULT_COUNTY_ID;
  } catch {
    return DEFAULT_COUNTY_ID;
  }
}

export interface RegistrySnapshot {
  invasives: InvasiveEntry[];
  natives: Record<string, NativePlant>;
  counties: County[];
  /** The county whose list is in use, e.g. "lake-il". */
  countyId: string;
  /** Shown in the Guide and About pages, e.g. "2026-12-01". */
  revision: string;
  /** server = the admin-managed list; bundled = the copy built into the app (server unreachable). */
  source: 'server' | 'bundled';
}

let snapshot: RegistrySnapshot = {
  invasives: bundledInvasives,
  natives: bundledNatives,
  counties: BUNDLED_COUNTIES,
  countyId: savedCounty(),
  revision: 'bundled',
  source: 'bundled',
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Replace the lists, e.g. after loading them from the server or after an admin edit. */
export function setRegistry(r: { invasives: InvasiveEntry[]; natives?: NativePlant[]; counties?: County[]; revision: string }): void {
  snapshot = {
    ...snapshot,
    invasives: r.invasives,
    natives: r.natives ? Object.fromEntries(r.natives.map((n) => [n.id, n])) : snapshot.natives,
    counties: r.counties?.length ? r.counties : snapshot.counties,
    revision: r.revision,
    source: 'server',
  };
  emit();
}

/** Switch county. The app reloads that county's list from the server. */
export function setCounty(id: string): void {
  try {
    localStorage.setItem(COUNTY_KEY, id);
  } catch {
    /* storage unavailable */
  }
  snapshot = { ...snapshot, countyId: id };
  emit();
}

export const getCountyId = () => snapshot.countyId;

/** The selected county's details; always returns something. */
export function currentCounty(s: RegistrySnapshot = snapshot): County {
  return s.counties.find((c) => c.id === s.countyId) ?? s.counties[0] ?? BUNDLED_COUNTIES[0];
}

export function getRegistry(): RegistrySnapshot {
  return snapshot;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The current invasive list; components re-render when it changes. */
export function useRegistry(): RegistrySnapshot {
  return useSyncExternalStore(subscribe, getRegistry);
}

/** Normalize a binomial for comparison: lowercase genus + species, no authors. Keep in step with server/registry.js. */
export function normalizeBinomial(name: string): string {
  return name
    .toLowerCase()
    .replace(/[×x]\s/g, '')
    .replace(/subsp\..*|var\..*|ssp\..*/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join(' ');
}

export function findInvasive(scientificName: string): InvasiveEntry | undefined {
  const key = normalizeBinomial(scientificName);
  return snapshot.invasives.find(
    (e) => normalizeBinomial(e.scientificName) === key || (e.synonyms ?? []).some((s) => normalizeBinomial(s) === key),
  );
}

export function findNative(scientificName: string): NativePlant | undefined {
  const key = normalizeBinomial(scientificName);
  return Object.values(snapshot.natives).find((n) => normalizeBinomial(n.scientificName) === key);
}

export function checkRegistry(scientificName: string): RegistryCheck {
  const invasive = findInvasive(scientificName);
  if (invasive) return { status: 'invasive', invasive };
  const native = findNative(scientificName);
  if (native) return { status: 'native', native };
  return { status: 'unlisted' };
}

export function getReplacements(entry: InvasiveEntry): NativePlant[] {
  return entry.replacements.map((id) => snapshot.natives[id]).filter(Boolean);
}

/** A few reliable natives to suggest alongside a native result. */
export const nativeSuggestions = (): NativePlant[] =>
  ['echinacea-purpurea', 'asclepias-syriaca', 'monarda-fistulosa'].map((id) => snapshot.natives[id]).filter(Boolean);
