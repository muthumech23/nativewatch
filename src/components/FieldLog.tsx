import { useEffect, useState, type ReactNode } from 'react';
import { adminApi } from '../services/adminApi';
import type { EddmapsReceipt, ScanRecord } from '../types';
import { formatCoords } from '../lib/geo';
import { receiptsToCsv, receiptsToJson, saveTextFile } from '../lib/exporter';
import { EDDMAPS_REPORT_URL, openExternal } from '../lib/eddmaps';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';

interface Props {
  receipts: EddmapsReceipt[];
  scans: ScanRecord[];
  onOpenScan: (s: ScanRecord) => void;
  onClear: () => void;
  onGoScan: () => void;
}

// One receipt per screen: an expanded receipt is about nine rows, so two would not fit a short phone.
const RECEIPTS_PER_PAGE = 1;
const SCANS_PER_PAGE = 5;

export function FieldLog({ receipts, scans, onOpenScan, onClear, onGoScan }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  // Live scans the server has saved to this account (from any device).
  const [accountTotal, setAccountTotal] = useState<number | null>(null);
  useEffect(() => {
    adminApi
      .myScans()
      .then((r) => setAccountTotal(r.total))
      .catch(() => setAccountTotal(null));
  }, [scans.length]);

  async function exportAs(kind: 'json' | 'csv') {
    const stamp = new Date().toISOString().slice(0, 10);
    const data = kind === 'json' ? receiptsToJson(receipts) : receiptsToCsv(receipts);
    const outcome = await saveTextFile(
      `nativewatch-eddmaps-log-${stamp}.${kind}`,
      data,
      kind === 'json' ? 'application/json' : 'text/csv',
    );
    setStatus(
      outcome === 'saved'
        ? `${kind.toUpperCase()} export saved.`
        : outcome === 'copied'
          ? `Downloads aren’t available here — ${kind.toUpperCase()} copied to clipboard instead.`
          : 'Export was cancelled or blocked by this viewer.',
    );
    setTimeout(() => setStatus(''), 5000);
  }

  // Screen 1: totals and export.
  const summary = (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-4 sm:pb-8">
      <div>
        <p className="label">Your Records</p>
        <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-forest">Field Log</h1>
      </div>

      <div className="card grid grid-cols-3 divide-x divide-hair text-center">
        <div className="p-3">
          <p className="font-mono text-xl font-bold text-rust">{receipts.length}</p>
          <p className="label mt-0.5">Reports</p>
        </div>
        <div className="p-3">
          <p className="font-mono text-xl font-bold text-ink">{scans.length}</p>
          <p className="label mt-0.5">Scans</p>
        </div>
        <div className="p-3">
          <p className="font-mono text-xl font-bold text-moss">{new Set(receipts.map((r) => r.scientificName)).size}</p>
          <p className="label mt-0.5">Species</p>
        </div>
      </div>

      {receipts.length > 0 ? (
        <div>
          <p className="label mb-2">Export the EDDMapS log</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-outline font-mono text-[13px]" onClick={() => exportAs('json')}>
              ↓ EXPORT JSON
            </button>
            <button type="button" className="btn-outline font-mono text-[13px]" onClick={() => exportAs('csv')}>
              ↓ EXPORT CSV
            </button>
          </div>
          {status && (
            <p role="status" className="mt-2 border border-hair bg-white p-2 font-mono text-[13px] text-forest">
              {status}
            </p>
          )}
        </div>
      ) : (
        <div className="card p-4 text-[15px] text-steel">
          No reports yet. Scan an invasive plant with ≥ 75% confidence to file your first EDDMapS report.
          <button type="button" onClick={onGoScan} className="btn-primary mt-3 w-full">
            Go to Scanner
          </button>
        </div>
      )}

      {accountTotal !== null && (
        <p className="card border-l-4 border-l-moss p-3 text-[15px] text-ink">
          <strong className="font-mono">{accountTotal}</strong> live scan{accountTotal === 1 ? '' : 's'} saved to your account and checked
          against your county’s invasive list.
        </p>
      )}

      <p className="mt-auto text-[13px] leading-snug text-steel">
        Photos, receipts and the recent-scan list are kept on this device. Use the page arrows to read the EDDMapS receipts and the recent
        scans.
      </p>
    </div>
  );

  // Screens 2+: EDDMapS receipts, one per screen, so an opened receipt always fits.
  // No receipts: the summary screen already explains how to file one, so no receipt screens are needed.
  const receiptGroups = receipts.length ? chunk(receipts, RECEIPTS_PER_PAGE) : [];
  const receiptPages: ReactNode[] = receiptGroups.map((group, pageIdx) => (
    <div key={pageIdx} className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-4 pt-4 sm:pb-8">
      <div className="flex items-end justify-between border-b border-ink pb-1.5">
        <h2 className="text-[15px] font-semibold uppercase tracking-wide text-forest">EDDMapS Receipts</h2>
        <span className="font-mono text-[12px] text-steel">{receipts.length} ON FILE</span>
      </div>
      <ul className="space-y-2">
        {group.map((r) => {
          const expanded = open === r.id;
          return (
            <li key={r.id} className="card">
              <button
                type="button"
                onClick={() => setOpen(expanded ? null : r.id)}
                aria-expanded={expanded}
                className="flex min-h-[60px] w-full items-start gap-3 p-2.5 text-left"
              >
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 bg-rust" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">{r.commonName}</span>
                  <span className="block font-mono text-[13px] italic text-steel">{r.scientificName}</span>
                  <span className="mt-1 block font-mono text-[12px] text-steel">
                    {r.id} · {new Date(r.submittedAt).toLocaleDateString()}
                  </span>
                </span>
                <span className="font-mono text-[15px] text-steel">{expanded ? '−' : '+'}</span>
              </button>
              {expanded && (
                <dl className="divide-y divide-dashed divide-hair border-t border-hair px-3 font-mono text-[13px]">
                  {[
                    ['STATUS', r.filedAt ? `Filed ${new Date(r.filedAt).toLocaleDateString()}` : 'Not filed yet'],
                    ['OBSERVER', r.observer],
                    ['OBSERVED', new Date(r.observedAt).toLocaleString()],
                    ['DENSITY', r.density],
                    ['CONFIDENCE', `${(r.confidence * 100).toFixed(1)}%${r.identificationMode === 'demo' ? ' (demo)' : ''}`],
                    ['COORDS', formatCoords(r)],
                    ['SITE', r.locationLabel],
                    ['COUNTY', r.county],
                    ...(r.notes ? [['NOTES', r.notes]] : []),
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 py-1">
                      <dt className="shrink-0 text-steel">{k}</dt>
                      <dd className="break-words text-right text-ink">{v}</dd>
                    </div>
                  ))}
                  <div className="py-1.5">
                    <button type="button" onClick={() => void openExternal(EDDMAPS_REPORT_URL)} className="btn-outline w-full text-[13px]">
                      {r.filedAt ? 'Open EDDMapS ↗' : 'File on EDDMapS ↗'}
                    </button>
                  </div>
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  ));

  // Screens after that: recent scans, five per screen, then the clear-log control on the last screen.
  const scanGroups = chunk(scans, SCANS_PER_PAGE);
  const scanPages: ReactNode[] = scanGroups.map((group, pageIdx) => (
    <div key={pageIdx} className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8">
      <div className="flex items-end justify-between border-b border-ink pb-1.5">
        <h2 className="text-[15px] font-semibold uppercase tracking-wide text-forest">Recent Scans</h2>
        <span className="font-mono text-[12px] text-steel">LAST {Math.min(scans.length, 25)}</span>
      </div>
      {scans.length === 0 ? (
        <p className="card p-4 text-[15px] text-steel">Scans you run will appear here so you can reopen the field report.</p>
      ) : (
        <ul className="card divide-y divide-hair">
          {group.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onOpenScan(s)} className="flex min-h-[60px] w-full items-center gap-3 px-3 py-2 text-left active:bg-forest-50">
                <span
                  className={`h-2.5 w-2.5 shrink-0 ${
                    s.registry.status === 'invasive' ? 'bg-rust' : s.registry.status === 'native' ? 'bg-moss' : 'bg-steel-light'
                  }`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-[15px] italic text-ink">{s.identify.best.scientificName}</span>
                  <span className="block font-mono text-[12px] text-steel">
                    {new Date(s.timestamp).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} ·{' '}
                    {(s.identify.best.score * 100).toFixed(0)}%
                  </span>
                </span>
                <span className="font-mono text-[15px] text-steel">→</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {pageIdx === scanGroups.length - 1 && (receipts.length > 0 || scans.length > 0) && (
        <div className="mt-auto">
          {confirmClear ? (
            <div className="card border-rust p-3">
              <p className="text-[15px] text-ink">Delete all receipts and scans stored on this device? This can’t be undone.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" className="btn-outline" onClick={() => setConfirmClear(false)}>
                  Keep
                </button>
                <button
                  type="button"
                  className="btn-rust"
                  onClick={() => {
                    onClear();
                    setConfirmClear(false);
                  }}
                >
                  Delete All
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmClear(true)} className="btn w-full border-hair bg-transparent font-mono text-[13px] text-rust">
              CLEAR FIELD LOG
            </button>
          )}
        </div>
      )}
    </div>
  ));

  const pages: ReactNode[] = [summary, ...receiptPages, ...scanPages];
  const titles = [
    'Summary',
    ...receiptGroups.map((_, i) => `Receipts ${i + 1}`),
    ...scanGroups.map((_, i) => `Scans ${i + 1}`),
  ];

  return <Pager pages={pages} titles={titles} />;
}
