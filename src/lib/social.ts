import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';

/**
 * Google and Apple sign-in inside the phone apps (native sheets). The ID token they return is handed to Supabase.
 * On the web the buttons use Supabase's redirect sign-in instead, so this file is only used in the iOS/Android apps.
 */
const env = import.meta.env;
const GOOGLE_WEB = env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined;
const GOOGLE_IOS = env.VITE_GOOGLE_IOS_CLIENT_ID as string | undefined;
const ios = Capacitor.getPlatform() === 'ios';

/** What this build can really do. Apple is iPhone-only: on Android it would need its own callback server. */
export const nativeProviders = { google: !!GOOGLE_WEB && (!ios || !!GOOGLE_IOS), apple: ios };

let ready: Promise<void> | null = null;
function init(): Promise<void> {
  if (!ready) {
    ready = SocialLogin.initialize({
      ...(nativeProviders.google ? { google: { webClientId: GOOGLE_WEB, iOSClientId: GOOGLE_IOS || undefined, iOSServerClientId: GOOGLE_WEB, mode: 'online' as const } } : {}),
      // No redirectUrl: with one, the plugin posts the Apple token to that address instead of returning it.
      ...(nativeProviders.apple ? { apple: { useProperTokenExchange: true } } : {}),
    }).catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

/** Apple's own text for "the person tapped Cancel" does not say so; the plugin's code does. Callers look for "cancelled". */
function tidyCancel(e: { code?: string }): never {
  throw e?.code === 'USER_CANCELLED' ? new Error('cancelled') : e;
}

/** iPhone: ask Apple to confirm the person again and return a one-time code, which our server uses to revoke Apple sign-in. */
export async function appleConfirmCode(): Promise<string | undefined> {
  if (!nativeProviders.apple) return undefined;
  await init();
  const res = await SocialLogin.login({ provider: 'apple', options: {} }).catch(tidyCancel);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (res.result as any)?.authorizationCode ?? undefined;
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** Google/Apple get the hash, Supabase gets the original and checks that they match. */
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
  return { raw, hashed: hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))) };
}

/** Ask Google or Apple to sign the person in. Returns the ID token (and, on iPhone, the nonce) for Supabase. */
export async function nativeSocialLogin(provider: 'google' | 'apple'): Promise<{ idToken: string; nonce?: string }> {
  await init();
  const n = ios ? await makeNonce() : null;
  const nonce = n ? { nonce: n.hashed } : {};
  const res = await SocialLogin.login(
    // No Google scopes: email and profile are included by default, and Android rejects the call if any are passed.
    provider === 'google' ? { provider: 'google', options: nonce } : { provider: 'apple', options: { scopes: ['name', 'email'], ...nonce } },
  ).catch(tidyCancel);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const idToken: string | null = (res.result as any)?.idToken ?? null;
  if (!idToken) throw new Error('Sign-in did not return an ID token. Please try again.');
  return { idToken, nonce: n?.raw };
}
