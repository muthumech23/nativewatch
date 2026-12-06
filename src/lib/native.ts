import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

/** True inside the iOS or Android app, false in a normal browser. */
export const isNative = (): boolean => Capacitor.isNativePlatform();

const TOKEN_KEY = 'nw.session';
let sessionToken: string | null = null;

/**
 * Call once before the app renders. In the native app the browser cookie is not usable (the page origin differs from
 * the API), so the session token lives in app storage and is sent as a Bearer header.
 */
export async function initNative(): Promise<void> {
  if (!isNative()) return;
  const { value } = await Preferences.get({ key: TOKEN_KEY });
  sessionToken = value;
}

export const getSessionToken = (): string | null => sessionToken;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
  if (!isNative()) return;
  if (token) void Preferences.set({ key: TOKEN_KEY, value: token });
  else void Preferences.remove({ key: TOKEN_KEY });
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

/** Headers and cookie mode every API call needs, for web and native alike. */
export function apiInit(): { headers: Record<string, string>; credentials: RequestCredentials } {
  const headers: Record<string, string> = { 'x-ir96': '1', 'x-device-id': deviceId() };
  if (isNative()) {
    headers['x-client'] = 'native';
    if (sessionToken) headers.authorization = `Bearer ${sessionToken}`;
    return { headers, credentials: 'omit' };
  }
  return { headers, credentials: 'include' };
}
