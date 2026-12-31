import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { getAccessToken, primeSession, supabase } from './supabase';

/** True inside the iOS or Android app, false in a normal browser. */
export const isNative = (): boolean => Capacitor.isNativePlatform();

/** Call once before the app renders: loads the saved Supabase session so the first API call is already signed in. */
export async function initNative(): Promise<void> {
  await primeSession();
}

const usedCodes = new Set<string>();

/**
 * Password-reset links return to the phone app as org.infiniterobotics96.nativewatch://auth?code=… . Trading the code
 * for a session makes Supabase announce PASSWORD_RECOVERY. The code only works in the app that asked for the email.
 * Returns a function that stops listening.
 */
export function listenForAuthLinks(onError: (message: string) => void): () => void {
  if (!isNative()) return () => undefined;
  const open = async (link?: string) => {
    if (!link?.startsWith('org.infiniterobotics96.nativewatch://auth')) return;
    const code = new URL(link).searchParams.get('code');
    if (!code || usedCodes.has(code) || !supabase) return;
    usedCodes.add(code);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) onError('This link has expired or was already used. Tap “Forgot password?” in this app to get a new one.');
  };
  const sub = App.addListener('appUrlOpen', (e) => void open(e.url));
  void App.getLaunchUrl().then((r) => open(r?.url)); // the link started the app
  return () => void sub.then((s) => s.remove());
}

/** A random id for this install, used only to count free guest scans per day. Not tied to a person. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem('nw.device');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('nw.device', id);
    }
    return id;
  } catch {
    return '';
  }
}

/** Headers every API call needs, for web and native alike. Sign-in is a Bearer token, never a cookie. */
export function apiInit(): { headers: Record<string, string>; credentials: RequestCredentials } {
  const headers: Record<string, string> = { 'x-ir96': '1', 'x-device-id': deviceId() };
  const token = getAccessToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (isNative()) headers['x-client'] = 'native';
  return { headers, credentials: 'omit' };
}
