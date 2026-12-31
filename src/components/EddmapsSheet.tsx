import { currentCounty, useRegistry } from '../data/lakeCountyDatabase';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Density, EddmapsReceipt, ScanRecord } from '../types';
import { formatLat, formatLng } from '../lib/geo';
import { storage, uid } from '../lib/storage';
import { BrandMark } from './Brand';
import { Pager, PageBreak } from './Pager';
import { copyText, EDDMAPS_APP_URL, EDDMAPS_REPORT_URL, getPhoto, openExternal, reportSummary, savePhoto } from '../lib/eddmaps';

const DENSITIES: { value: Density; hint: string }[] = [
  { value: 'Single Plant', hint: '1 plant' },
  { value: 'Scattered Patch', hint: '2–50, gaps between' },
  { value: 'Dense Monoculture', hint: 'Solid stand' },
];

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}

interface Props {
  scan: ScanRecord;
  onClose: () => void;
  onSubmit: (r: EddmapsReceipt) => void;
  onFiled: (id: string) => void;
  onViewLog: () => void;
}

export function EddmapsSheet({ scan, onClose, onSubmit, onFiled, onViewLog }: Props) {
  const county = currentCounty(useRegistry());
  const species = scan.registry.invasive;
  const [observer, setObserver] = useState(() => storage.loadObserver());
  const [observedAt, setObservedAt] = useState(() => toLocalInput(scan.timestamp));
  const [lat, setLat] = useState(scan.location.lat.toFixed(6));
  const [lng, setLng] = useState(scan.location.lng.toFixed(6));
  const [density, setDensity] = useState<Density | null>(null);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<EddmapsReceipt | null>(null);
  const [filed, setFiled] = useState(false);
  const [note, setNote] = useState<'' | 'copied' | 'saved'>('');
  const reportUrl = county.eddmapsUrl || EDDMAPS_REPORT_URL;
  const photoUrl = useMemo(() => {
    const b = getPhoto(scan.id);
    return b ? URL.createObjectURL(b) : scan.thumbnail ?? '';
  }, [scan]);

  async function copy() {
    if (receipt && (await copyText(reportSummary(receipt)))) setNote('copied');
  }
  async function savePic() {
    const r = await savePhoto(scan.id, `nativewatch-${scan.identify.best.scientificName.replace(/\W+/g, '-').toLowerCase()}`);
    if (r !== 'missing') setNote('saved');
  }
  function markFiled() {
    if (!receipt) return;
    onFiled(receipt.id);
    setFiled(true);
  }

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: string[] = [];
    const la = Number(lat);
    const ln = Number(lng);
    if (!observer.trim()) errs.push('Observer name is required.');
    if (!density) errs.push('Select an infestation density.');
    if (!Number.isFinite(la) || la < -90 || la > 90) errs.push('Latitude must be a valid number.');
    if (!Number.isFinite(ln) || ln < -180 || ln > 180) errs.push('Longitude must be a valid number.');
    setErrors(errs);
    if (errs.length || !density) return;

    storage.saveObserver(observer.trim());
    const r: EddmapsReceipt = {
      id: uid('EDD-LC'),
      submittedAt: new Date().toISOString(),
      observedAt: new Date(observedAt).toISOString(),
      observer: observer.trim(),
      lat: la,
      lng: ln,
      locationLabel: scan.location.label,
      county: `${county.name}, ${county.state}`,
      scientificName: scan.identify.best.scientificName,
      commonName: species?.commonName ?? scan.identify.best.commonName,
      density,
      confidence: scan.identify.best.score,
      identificationMode: scan.identify.mode,
      notes: notes.trim(),
      scanId: scan.id,
    };
    onSubmit(r);
    setReceipt(r);
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-center bg-ink/60" role="dialog" aria-modal="true" aria-label="EDDMapS report">
      <div className="flex h-[100dvh] w-full flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] border-x border-hair bg-alabaster">
        <div className="flex min-h-[56px] items-center justify-between border-b border-hair bg-white px-4">
          <div>
            <p className="label">EDDMapS // Early Detection</p>
            <p className="text-[15px] font-semibold text-forest">{receipt ? 'Ready to file' : 'Invasive Species Report'}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-outline min-w-[44px] px-3 font-mono text-[13px]" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden">
          {receipt ? (
            <Pager>
              <div className="card overflow-hidden">
                <div className="flex items-center justify-between bg-forest px-4 py-3 text-white">
                  <span className="font-mono text-[13px] font-bold tracking-[0.14em]">✓ REPORT READY</span>
                  <BrandMark size={16} />
                </div>
                <dl className="divide-y divide-dashed divide-hair px-4 font-mono text-[12px]">
                  {[
                    ['SPECIES', `${receipt.commonName} · ${receipt.scientificName}`],
                    ['OBSERVED', new Date(receipt.observedAt).toLocaleString()],
                    ['DENSITY', receipt.density.toUpperCase()],
                    ['LAT', formatLat(receipt.lat)],
                    ['LONG', formatLng(receipt.lng)],
                    ['COUNTY', receipt.county.toUpperCase()],
                    ['OBSERVER', receipt.observer],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 py-2">
                      <dt className="shrink-0 text-steel">{k}</dt>
                      <dd className="break-words text-right text-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <button type="button" className="btn-outline w-full" onClick={copy}>
                {note === 'copied' ? '✓ Copied' : 'Copy report text'}
              </button>
              <p className="text-[14px] text-steel">Paste this into the EDDMapS form so you don’t have to retype it.</p>

              <PageBreak />
              <div className="card border-l-4 border-l-rust p-3 text-[15px] leading-snug text-ink">
                <p className="font-mono text-[13px] font-bold tracking-wider text-rust">ADD YOUR OWN PHOTO</p>
                <p className="mt-1">EDDMapS asks for a photo you took. Save yours to this phone, then attach it in EDDMapS.</p>
              </div>
              <div className="flex h-40 items-center justify-center overflow-hidden border border-hair bg-white">
                {photoUrl ? <img src={photoUrl} alt="Your photo of the plant" className="h-full w-full object-contain" /> : <p className="px-4 text-center text-[14px] text-steel">Photo not available. Use the photo from your camera roll.</p>}
              </div>
              <button type="button" className="btn-outline w-full" onClick={savePic} disabled={!photoUrl}>
                {note === 'saved' ? '✓ Photo saved' : 'Save photo to my phone'}
              </button>

              <PageBreak />
              <div className="card border-l-4 border-l-steel p-3 text-[15px] leading-snug text-ink">
                <p className="font-mono text-[13px] font-bold tracking-wider text-steel">FINAL STEP — FILE WITH EDDMAPS</p>
                <p className="mt-1">EDDMapS needs a free account to accept a sighting. Sign in there, paste your report text, attach your photo and submit.</p>
              </div>
              <button type="button" onClick={() => void openExternal(reportUrl)} className="btn-rust w-full">
                Open EDDMapS ↗
              </button>
              <button type="button" onClick={() => void openExternal(EDDMAPS_APP_URL)} className="btn-outline w-full">
                Get the EDDMapS app ↗
              </button>

              <PageBreak />
              {filed ? (
                <div className="card border-moss p-3 font-mono text-[13px] text-moss">✓ MARKED AS FILED. YOUR FIELD LOG SHOWS IT.</div>
              ) : (
                <div className="card p-3 text-[15px] text-ink">
                  <p className="font-semibold">Did you submit it on EDDMapS?</p>
                  <p className="mt-1 text-steel">We can’t see your EDDMapS account, so tell us. This only updates your Field Log.</p>
                </div>
              )}
              <div className="space-y-2">
                {!filed && (
                  <button type="button" onClick={markFiled} className="btn-primary w-full">
                    Yes, I submitted it
                  </button>
                )}
                <button type="button" onClick={onViewLog} className="btn-outline w-full">
                  {filed ? 'View Field Log' : 'Not yet, finish later'}
                </button>
                <button type="button" onClick={onClose} className="btn-outline w-full">
                  Back to Scan Result
                </button>
              </div>
            </Pager>
          ) : (
            <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
              <Pager>
              <div className="card border-l-4 border-l-rust p-3">
                <p className="label">Species</p>
                <p className="mt-0.5 font-semibold text-ink">{species?.commonName ?? scan.identify.best.commonName}</p>
                <p className="font-mono text-[15px] italic text-steel">{scan.identify.best.scientificName}</p>
                <p className="mt-1 font-mono text-[13px] text-steel">
                  PL@NTNET {(scan.identify.best.score * 100).toFixed(1)}% · {county.name.toUpperCase()} LIST CONFIRMED
                </p>
              </div>

              <label className="block">
                <span className="label">Observer name</span>
                <input className="field mt-1" value={observer} onChange={(e) => setObserver(e.target.value)} placeholder="First and last name" autoComplete="name" />
              </label>

              <label className="block">
                <span className="label">Date / time observed</span>
                <input type="datetime-local" className="field mt-1 font-mono" value={observedAt} onChange={(e) => setObservedAt(e.target.value)} />
              </label>

              <PageBreak />
              <fieldset>
                <legend className="label">GPS coordinates (decimal degrees)</legend>
                <div className="mt-1 space-y-2">
                  <input inputMode="decimal" className="field font-mono" value={lat} onChange={(e) => setLat(e.target.value)} aria-label="Latitude" />
                  <input inputMode="decimal" className="field font-mono" value={lng} onChange={(e) => setLng(e.target.value)} aria-label="Longitude" />
                </div>
                <p className="mt-1 text-[13px] text-steel">{scan.location.label}</p>
              </fieldset>

              <label className="block">
                <span className="label">County</span>
                <input className="field mt-1 bg-alabaster text-steel" value={`${county.name}, ${county.state}`} readOnly />
              </label>

              <fieldset>
                <legend className="label">Infestation density</legend>
                <div className="mt-1 grid grid-cols-3 border border-hair bg-white" role="radiogroup">
                  {DENSITIES.map((d) => {
                    const active = density === d.value;
                    return (
                      <button
                        key={d.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setDensity(d.value)}
                        className={`flex min-h-[64px] flex-col items-center justify-center border-r border-hair px-1 text-center last:border-r-0 ${
                          active ? 'bg-forest text-white' : 'text-ink'
                        }`}
                      >
                        <span className="text-[13px] font-medium leading-tight">{d.value}</span>
                        <span className={`mt-0.5 font-mono text-[13px] ${active ? 'text-white/80' : 'text-steel-light'}`}>{d.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <label className="block">
                <span className="label">Field notes (optional)</span>
                <textarea
                  className="field mt-1 min-h-[72px] py-2"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Habitat, approx. patch size, fruiting/flowering stage…"
                />
              </label>

              {errors.length > 0 && (
                <ul className="border border-rust bg-rust-50 p-3 text-[15px] text-rust">
                  {errors.map((e) => (
                    <li key={e}>— {e}</li>
                  ))}
                </ul>
              )}

              <button type="submit" className="btn-rust min-h-[56px] w-full text-base">
                Prepare My Report
              </button>
              </Pager>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
