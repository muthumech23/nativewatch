import type { EddmapsReceipt, ScanRecord } from '../types';

const RECEIPTS = 'ir96.receipts';
const SCANS = 'ir96.scans';
const OBSERVER = 'ir96.observer';
const ONBOARDED = 'ir96.onboarded';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable — app keeps working in memory */
  }
}

export const storage = {
  loadReceipts: () => read<EddmapsReceipt[]>(RECEIPTS, []),
  saveReceipts: (r: EddmapsReceipt[]) => write(RECEIPTS, r),
  loadScans: () => read<ScanRecord[]>(SCANS, []),
  saveScans: (s: ScanRecord[]) => write(SCANS, s.slice(0, 25)),
  loadObserver: () => read<string>(OBSERVER, ''),
  saveObserver: (name: string) => write(OBSERVER, name),
  isOnboarded: () => read<boolean>(ONBOARDED, false),
  setOnboarded: () => write(ONBOARDED, true),
};

export function uid(prefix: string): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}
