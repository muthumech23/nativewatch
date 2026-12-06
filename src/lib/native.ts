import { Capacitor } from '@capacitor/core';
import { getAccessToken, primeSession } from './supabase';

/** True inside the iOS or Android app, false in a normal browser. */
export const isNative = (): boolean => Capacitor.isNativePlatform();

/** Call once before the app renders: loads the saved Supabase session so the first API call is already signed in. */
export async function initNative(): Promise<void> {
  await primeSession();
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
