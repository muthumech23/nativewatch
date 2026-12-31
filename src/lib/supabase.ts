import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { nativeProviders } from './social';

/**
 * Supabase Auth in the app: email + password, Google, Apple and password reset. The project URL and the public
 * "anon" key are meant to ship inside the app (they can read nothing: every table has Row Level Security with no
 * policies, and all data goes through our server). Without them the app still works as a guest.
 */
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const native = Capacitor.isNativePlatform();

// On the phone the session lives in app storage (Capacitor Preferences); on the web, in the browser.
const nativeStorage = {
  getItem: async (k: string) => (await Preferences.get({ key: k })).value,
  setItem: async (k: string, v: string) => void (await Preferences.set({ key: k, value: v })),
  removeItem: async (k: string) => void (await Preferences.remove({ key: k })),
};

export const supabase: SupabaseClient | null =
  URL && ANON
    ? createClient(URL, ANON, {
        auth: {
          storage: native ? nativeStorage : undefined,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: !native,
          flowType: 'pkce',
        },
      })
    : null;

export const supabaseUrl = URL ?? '';

let accessToken: string | null = null;
supabase?.auth.onAuthStateChange((_event, session: Session | null) => {
  accessToken = session?.access_token ?? null;
});

/** Load any saved session once, before the first API call. */
export async function primeSession(): Promise<void> {
  if (!supabase) return;
  const { data } = await supabase.auth.getSession();
  accessToken = data.session?.access_token ?? null;
}

/** The current access token, sent to our server as `Authorization: Bearer`. */
export const getAccessToken = (): string | null => accessToken;

/** Which sign-in methods the Supabase project has switched on (read from its public settings) and this app build supports. */
export async function enabledProviders(): Promise<{ google: boolean; apple: boolean }> {
  if (!URL || !ANON) return { google: false, apple: false };
  try {
    const r = await fetch(`${URL}/auth/v1/settings`, { headers: { apikey: ANON } });
    const j = (await r.json()) as { external?: Record<string, boolean> };
    const can = native ? nativeProviders : { google: true, apple: true };
    return { google: can.google && !!j.external?.google, apple: can.apple && !!j.external?.apple };
  } catch {
    return { google: false, apple: false };
  }
}
