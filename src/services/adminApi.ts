import { apiInit, isNative } from '../lib/native';
import { appleConfirmCode, nativeSocialLogin } from '../lib/social';
import { supabase } from '../lib/supabase';
/**
 * Client for the NativeWatch server (server/index.js). Accounts, sign-in, saved scans, the invasive plant list,
 * API keys and the activity log live on the server; when it is not reachable (for example in a static preview)
 * the app runs as a guest with the bundled plant list.
 */
import type { County, InvasiveEntry, NativePlant, RegistryStatus } from '../types';

/** owner and admin come from OWNER_EMAIL / ADMIN_EMAILS in the server's .env; everyone else is a member. */
export type Role = 'owner' | 'admin' | 'member';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: 'invited' | 'active' | 'disabled';
  createdAt: string;
  lastLoginAt: string | null;
}

export interface ManagedKey {
  id: string;
  provider: string;
  label: string;
  masked: string;
  active: boolean;
  createdBy: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  useCount: number;
}

export interface AuditEvent {
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface OutboxMessage {
  id: number;
  at: string;
  to: string;
  subject: string;
  delivered: number;
  error: string | null;
}

/** An invasive species as admins see it: the app's entry plus whether it is live. */
export interface ManagedSpecies extends InvasiveEntry {
  active: boolean;
  updatedAt: string;
  updatedBy: string | null;
}

/** The fields an admin edits; list fields are one item per line. */
export interface SpeciesInput {
  scientificName: string;
  commonName: string;
  tier: number;
  family: string;
  synonyms: string[];
  habitat: string;
  origin: string;
  introduced: string;
  identification: string;
  bestTiming: string;
  impact: string[];
  eradication: string[];
  disposal: string;
  safety: string;
  replacements: string[];
  active: boolean;
  spread: string;
  pros: string[];
  cons: string[];
  biodiversity: string;
  sources: string[];
  contentStatus: 'draft' | 'approved';
}

export interface LlmSpend {
  enabled: boolean;
  model: string;
  month: string;
  usd: number;
  calls: number;
  cap: number;
}

/** What Claude drafts for a species: descriptive fields only, never tier, county or replacements. */
export type SpeciesDraft = Partial<
  Pick<SpeciesInput, 'family' | 'habitat' | 'origin' | 'introduced' | 'identification' | 'bestTiming' | 'spread' | 'impact' | 'pros' | 'cons' | 'eradication' | 'disposal' | 'biodiversity'>
>;

export interface ManagedNative extends NativePlant {
  active: boolean;
}

export interface NativeInput {
  scientificName: string;
  commonName: string;
  form: string;
  sun: string;
  soil: string;
  benefits: string;
  maintenance: string;
  active: boolean;
}

export interface SavedScan {
  id: string;
  createdAt: string;
  scientificName: string;
  commonName: string;
  score: number;
  registryStatus: RegistryStatus;
  speciesId: string | null;
  lat: number | null;
  lng: number | null;
  site: string | null;
  /** Admin view only: the account name of the person who scanned. */
  observer?: string;
}

export interface AppUsage {
  day: string;
  guest: number;
  member: number;
  total: number;
  appPerDay: number;
  guestShare: number;
}

/** True for owner and admin: the roles that may open the Admin console. */
export const isAdmin = (u: AdminUser | null | undefined) => u?.role === 'owner' || u?.role === 'admin';

const BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    const init = apiInit();
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: init.credentials,
      headers: { ...init.headers, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Can’t reach the NativeWatch server. Check your connection.', 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  return data;
}

function needSupabase() {
  if (!supabase) throw new ApiError('Sign-in isn’t available right now. Please try again later.', 0);
  return supabase;
}

let healthPromise: Promise<boolean> | null = null;

/** True when the NativeWatch server is reachable from this page (cached). */
export function serverAvailable(): Promise<boolean> {
  if (!healthPromise) {
    healthPromise = (async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 2500);
        const res = await fetch(`${BASE}/api/health`, { signal: ctrl.signal, credentials: apiInit().credentials });
        clearTimeout(t);
        if (!res.ok) return false;
        const data = (await res.json()) as { service?: string };
        return data.service === 'nativewatch';
      } catch {
        return false;
      }
    })();
  }
  return healthPromise;
}

export const adminApi = {
  config: () =>
    request<{ plantnet: { active: boolean; source: 'admin' | 'env' | 'none' }; guest: { perDay: number; remaining: number }; demoPin: boolean }>('GET', '/api/config'),
  usage: () => request<AppUsage>('GET', '/api/admin/usage'),
  contact: (m: { name: string; email: string; subject: string; message: string; website?: string }) =>
    request<{ ok: true }>('POST', '/api/contact', m),

  // ---- Accounts: Supabase Auth does the sign-in; the server keeps our profile for each person ----
  me: () => request<{ user: AdminUser | null; needsTerms?: boolean }>('GET', '/api/auth/me'),
  acceptTerms: (version: string) => request<{ ok: true }>('POST', '/api/auth/terms', { accepted: true, version }),
  login: async (email: string, password: string) => {
    const sb = needSupabase();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new ApiError(/confirm/i.test(error.message) ? 'Confirm your email first: open the link we sent you.' : 'Email or password is incorrect.', 400);
    return adminApi.me();
  },
  /** Returns signedIn=false when Supabase wants the email confirmed first. */
  signup: async (name: string, email: string, password: string) => {
    const sb = needSupabase();
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: window.location.origin } });
    if (error) throw new ApiError(error.message, 400);
    return { signedIn: !!data.session };
  },
  forgotPassword: async (email: string) => {
    // Phone: the link lands on a page of our server whose button opens the app (see listenForAuthLinks).
    const redirectTo = isNative() ? `${BASE}/auth/app` : window.location.origin;
    const { error } = await needSupabase().auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw new ApiError('Could not send the email. Try again in a minute.', 400);
  },
  /** After a reset link: set the new password (the link already signed the person in). */
  setPassword: async (password: string) => {
    const { error } = await needSupabase().auth.updateUser({ password });
    if (error) throw new ApiError(error.message, 400);
    return adminApi.me();
  },
  changePassword: async (current: string, next: string) => {
    const sb = needSupabase();
    const { data } = await sb.auth.getUser();
    const email = data.user?.email;
    if (!email) throw new ApiError('Sign in first.', 401);
    const check = await sb.auth.signInWithPassword({ email, password: current });
    if (check.error) throw new ApiError('Current password is incorrect.', 400);
    const { error } = await sb.auth.updateUser({ password: next });
    if (error) throw new ApiError(error.message, 400);
  },
  /** Native app: the phone's Google/Apple sheet, then Supabase. Web: Supabase's redirect (the page reloads on return). */
  socialLogin: async (provider: 'google' | 'apple') => {
    const sb = needSupabase();
    if (isNative()) {
      const { idToken, nonce } = await nativeSocialLogin(provider);
      const { error } = await sb.auth.signInWithIdToken({ provider, token: idToken, nonce });
      if (error) throw new ApiError('Could not sign you in. Please try again.', 400);
      return adminApi.me();
    }
    const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } });
    if (error) throw new ApiError('Could not start sign-in. Please try again.', 400);
    return null;
  },
  demoLogin: async (pin: string) => {
    const r = await request<{ session: { access_token: string; refresh_token: string } }>('POST', '/api/auth/demo', { pin });
    const { error } = await needSupabase().auth.setSession(r.session);
    if (error) throw new ApiError('Could not start the demo session.', 400);
    return adminApi.me();
  },
  logout: async () => {
    await supabase?.auth.signOut();
  },
  /** Returns true when the person still has to remove NativeWatch from their Apple account themselves. */
  deleteAccount: async (b: { confirm: string }) => {
    const { data } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
    const usesApple = !!data.user?.identities?.some((i) => i.provider === 'apple');
    let appleCode: string | undefined;
    if (usesApple) {
      appleCode = await appleConfirmCode().catch((e) => {
        if (/cancel/i.test(e instanceof Error ? e.message : '')) throw new ApiError('Confirm with Apple to delete your account.', 400);
        return undefined;
      });
    }
    const r = await request<{ ok: true; appleRevoked?: boolean }>('DELETE', '/api/auth/account', { ...b, appleCode });
    await supabase?.auth.signOut();
    return usesApple && !r.appleRevoked;
  },

  keys: () => request<{ keys: ManagedKey[]; envFallback: boolean }>('GET', '/api/admin/keys'),
  addKey: (k: { label: string; value: string; activate: boolean }) => request<{ ok: true }>('POST', '/api/admin/keys', { provider: 'plantnet', ...k }),
  activateKey: (id: string) => request<{ ok: true }>('POST', `/api/admin/keys/${id}/activate`),
  deactivateKey: (id: string) => request<{ ok: true }>('POST', `/api/admin/keys/${id}/deactivate`),
  deleteKey: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/keys/${id}`),
  audit: () => request<{ events: AuditEvent[] }>('GET', '/api/admin/audit'),

  registry: (county?: string) =>
    request<{ county: string; counties: County[]; revision: string; invasives: InvasiveEntry[]; natives: NativePlant[] }>(
      'GET',
      `/api/registry${county ? `?county=${encodeURIComponent(county)}` : ''}`,
    ),
  myScans: () => request<{ total: number; scans: SavedScan[] }>('GET', '/api/scans'),
  species: (county: string) =>
    request<{ county: string; counties: County[]; revision: string; species: ManagedSpecies[] }>('GET', `/api/admin/species?county=${encodeURIComponent(county)}`),
  addSpecies: (county: string, s: SpeciesInput) => request<{ species: ManagedSpecies }>('POST', `/api/admin/species?county=${encodeURIComponent(county)}`, s),
  llm: () => request<LlmSpend>('GET', '/api/admin/llm'),
  draftSpecies: (b: { scientificName: string; commonName: string; county: string; regenerate?: boolean }) =>
    request<{ draft: SpeciesDraft; cached: boolean; spend: LlmSpend }>('POST', '/api/admin/species/draft', b),
  natives: () => request<{ natives: ManagedNative[] }>('GET', '/api/admin/natives'),
  saveNative: (id: string | null, n: NativeInput) =>
    id ? request<{ native: ManagedNative }>('PUT', `/api/admin/natives/${encodeURIComponent(id)}`, n) : request<{ native: ManagedNative }>('POST', '/api/admin/natives', n),
  deleteNative: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/natives/${encodeURIComponent(id)}`),
  counties: () => request<{ counties: County[] }>('GET', '/api/admin/counties'),
  addCounty: (c: { name: string; state: string; note?: string }) => request<{ counties: County[] }>('POST', '/api/admin/counties', c),
  updateCounty: (id: string, c: Partial<Pick<County, 'active' | 'listStatus' | 'eddmapsUrl' | 'note'>>) =>
    request<{ counties: County[] }>('PUT', `/api/admin/counties/${encodeURIComponent(id)}`, c),
  updateSpecies: (id: string, s: SpeciesInput) => request<{ species: ManagedSpecies }>('PUT', `/api/admin/species/${encodeURIComponent(id)}`, s),
  deleteSpecies: (id: string) => request<{ ok: true }>('DELETE', `/api/admin/species/${encodeURIComponent(id)}`),
  communityScans: () =>
    request<{ scans: SavedScan[]; counts: Record<RegistryStatus, number> }>('GET', '/api/admin/scans'),
  outbox: () => request<{ messages: OutboxMessage[]; emailConfigured: boolean }>('GET', '/api/admin/outbox'),
};

/**
 * Send a photo through the server's Pl@ntNet proxy (the key stays on the server). For signed-in people the server
 * also saves the scan, with this location, to their account.
 */
export async function identifyViaServer(
  image: Blob,
  where?: { lat: number; lng: number; site: string; county?: string },
  signal?: AbortSignal,
): Promise<Response> {
  const q = where ? `?${new URLSearchParams({ lat: String(where.lat), lng: String(where.lng), site: where.site, ...(where.county ? { county: where.county } : {}) })}` : '';
  return fetch(`${BASE}/api/identify${q}`, {
    method: 'POST',
    headers: { ...apiInit().headers, 'content-type': image.type || 'image/jpeg' },
    body: image,
    signal,
    credentials: apiInit().credentials,
  });
}
