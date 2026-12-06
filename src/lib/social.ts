import { SocialLogin } from '@capgo/capacitor-social-login';
import { isNative } from './native';

export interface SocialConfig {
  google: { webClientId: string; iosClientId: string } | null;
  apple: { clientId: string } | null;
}

let ready: Promise<void> | null = null;

/** Set up Google and Apple sign-in once. Safe to call repeatedly. */
export function initSocial(cfg: SocialConfig): Promise<void> {
  if (!ready) {
    ready = SocialLogin.initialize({
      ...(cfg.google
        ? { google: { webClientId: cfg.google.webClientId, iOSClientId: cfg.google.iosClientId || undefined, iOSServerClientId: cfg.google.webClientId, mode: 'online' as const } }
        : {}),
      ...(cfg.apple ? { apple: { clientId: cfg.apple.clientId, redirectUrl: window.location.origin } } : {}),
    }).catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

/** Ask Google or Apple to sign the person in. Returns the ID token our server verifies. */
export async function socialLogin(provider: 'google' | 'apple', cfg: SocialConfig): Promise<{ idToken: string; name: string }> {
  await initSocial(cfg);
  const res = await SocialLogin.login(
    provider === 'google'
      ? { provider: 'google', options: { scopes: ['email', 'profile'] } }
      : { provider: 'apple', options: { scopes: ['name', 'email'] } },
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = res.result as any;
  const idToken: string | null = result?.idToken ?? null;
  if (!idToken) throw new Error('Sign-in did not return an ID token. Please try again.');
  const p = result?.profile ?? {};
  const name = [p.givenName, p.familyName].filter(Boolean).join(' ') || p.name || '';
  return { idToken, name };
}

/** Apple sign-in is offered on iPhones/Macs and on the web; Android uses it only through the web flow. */
export const appleAvailable = (cfg: SocialConfig): boolean => !!cfg.apple && (!isNative() || /iPhone|iPad|Mac/.test(navigator.userAgent) || true);
