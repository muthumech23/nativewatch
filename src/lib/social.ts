import { SocialLogin } from '@capgo/capacitor-social-login';

/**
 * Google and Apple sign-in inside the phone apps (native sheets). The ID token they return is handed to Supabase.
 * On the web the buttons use Supabase's redirect sign-in instead, so this file is only used in the iOS/Android apps.
 */
const env = import.meta.env;
const GOOGLE_WEB = env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined;
const GOOGLE_IOS = env.VITE_GOOGLE_IOS_CLIENT_ID as string | undefined;
const APPLE = env.VITE_APPLE_CLIENT_ID as string | undefined;

let ready: Promise<void> | null = null;
function init(): Promise<void> {
  if (!ready) {
    ready = SocialLogin.initialize({
      ...(GOOGLE_WEB ? { google: { webClientId: GOOGLE_WEB, iOSClientId: GOOGLE_IOS || undefined, iOSServerClientId: GOOGLE_WEB, mode: 'online' as const } } : {}),
      ...(APPLE ? { apple: { clientId: APPLE, redirectUrl: 'https://localhost' } } : {}),
    }).catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

/** Ask Google or Apple to sign the person in. Returns the ID token for Supabase. */
export async function nativeSocialLogin(provider: 'google' | 'apple'): Promise<{ idToken: string }> {
  await init();
  const res = await SocialLogin.login(
    // No Google scopes: email and profile are included by default, and Android rejects the call if any are passed.
    provider === 'google' ? { provider: 'google', options: {} } :{ provider: 'apple', options: { scopes: ['name', 'email'] } },
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const idToken: string | null = (res.result as any)?.idToken ?? null;
  if (!idToken) throw new Error('Sign-in did not return an ID token. Please try again.');
  return { idToken };
}
