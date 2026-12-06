import brand from '../../shared/brand.json';
import type { EddmapsReceipt } from '../types';
import { isNative } from './native';

/**
 * EDDMapS hand-off. EDDMapS has no public submit API and needs the reporter's own account, so the app prepares
 * the report, keeps the person's own photo, and opens EDDMapS for them to file it.
 * The county's own link (set by an admin) wins over these defaults.
 */
export const EDDMAPS_REPORT_URL = brand.eddmapsReportUrl;
export const EDDMAPS_APP_URL = brand.eddmapsAppUrl;

/** Opens EDDMapS in the in-app browser on phones and in a new tab on the web. */
export async function openExternal(url: string): Promise<void> {
  if (isNative()) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

// The full-size photo is kept in memory for this session only (the saved scan keeps just a small thumbnail).
const photos = new Map<string, Blob>();
export const rememberPhoto = (scanId: string, blob?: Blob) => {
  if (blob) photos.set(scanId, blob);
};
export const getPhoto = (scanId: string): Blob | undefined => photos.get(scanId);

/** Save the photo to the phone: the share sheet where it supports files, otherwise a download. */
export async function savePhoto(scanId: string, name: string): Promise<'shared' | 'downloaded' | 'missing'> {
  const blob = photos.get(scanId);
  if (!blob) return 'missing';
  const file = new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'Plant photo for EDDMapS' });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

/** Plain-text summary, in the order EDDMapS asks for things, ready to paste into its form. */
export function reportSummary(r: EddmapsReceipt): string {
  return [
    `Species: ${r.commonName} (${r.scientificName})`,
    `Date observed: ${new Date(r.observedAt).toLocaleString()}`,
    `Location: ${r.lat.toFixed(6)}, ${r.lng.toFixed(6)} — ${r.locationLabel}`,
    `County: ${r.county}`,
    `Infestation density: ${r.density}`,
    `Identified with Pl@ntNet in Bioglow NativeWatch (${(r.confidence * 100).toFixed(0)}% match)`,
    ...(r.notes ? [`Notes: ${r.notes}`] : []),
    `Observer: ${r.observer}`,
  ].join('\n');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
