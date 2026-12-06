import type { EddmapsReceipt } from '../types';

const CSV_COLUMNS: (keyof EddmapsReceipt)[] = [
  'id',
  'submittedAt',
  'observedAt',
  'observer',
  'scientificName',
  'commonName',
  'density',
  'confidence',
  'identificationMode',
  'lat',
  'lng',
  'locationLabel',
  'county',
  'notes',
  'scanId',
  'filedAt',
];

export function receiptsToJson(receipts: EddmapsReceipt[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      source: 'Bioglow NativeWatch',
      count: receipts.length,
      reports: receipts,
    },
    null,
    2,
  );
}

export function receiptsToCsv(receipts: EddmapsReceipt[]): string {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = receipts.map((r) =>
    CSV_COLUMNS.map((c) => esc(c === 'confidence' ? (r.confidence * 100).toFixed(1) : r[c])).join(','),
  );
  return [CSV_COLUMNS.join(','), ...rows].join('\n');
}

interface DownloadsNs {
  save: (opts: { filename: string; data: string | Blob; mimeType?: string }) => Promise<unknown>;
}
interface ClaudeHost {
  use: (name: string) => Promise<unknown>;
}

let downloadsPromise: Promise<DownloadsNs | null> | null = null;

/** Resolve the hosted-page downloads capability when available (claude.ai artifact), else null. */
export function getDownloads(): Promise<DownloadsNs | null> {
  if (!downloadsPromise) {
    const host = (window as unknown as { claude?: ClaudeHost }).claude;
    downloadsPromise = host?.use
      ? host.use('downloads').then((d) => (d as DownloadsNs) ?? null).catch(() => null)
      : Promise.resolve(null);
  }
  return downloadsPromise;
}

export type SaveOutcome = 'saved' | 'copied' | 'failed';

/** Save a text file: hosted downloads capability → standard browser download → clipboard copy. */
export async function saveTextFile(filename: string, data: string, mimeType: string): Promise<SaveOutcome> {
  const downloads = await Promise.race([
    getDownloads(),
    new Promise<null>((r) => setTimeout(() => r(null), 1500)),
  ]);
  if (downloads) {
    try {
      await downloads.save({ filename, data, mimeType });
      return 'saved';
    } catch {
      /* declined or failed — fall through */
    }
  }
  const inSandbox = (window as unknown as { claude?: ClaudeHost }).claude !== undefined;
  if (!inSandbox) {
    try {
      const url = URL.createObjectURL(new Blob([data], { type: mimeType }));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return 'saved';
    } catch {
      /* fall through */
    }
  }
  try {
    await navigator.clipboard.writeText(data);
    return 'copied';
  } catch {
    return 'failed';
  }
}
