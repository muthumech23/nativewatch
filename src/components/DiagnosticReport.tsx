import { PoweredByPlantNet } from './PoweredByPlantNet';
import type { ReactNode } from 'react';
import type { NativePlant, ScanRecord } from '../types';
import { VerificationReceipt } from './VerificationReceipt';
import { SpecimenPhoto } from './SpecimenPhoto';
import { Pager, usePagerGo } from './Pager';
import { TIER_LABEL, currentCounty, getReplacements, nativeSuggestions, useRegistry } from '../data/lakeCountyDatabase';
import { formatLat, formatLng } from '../lib/geo';
import type { SpecimenId } from '../data/specimens';

export const REPORT_THRESHOLD = 0.75;

interface Props {
  scan: ScanRecord;
  reported: boolean;
  /** Reports and saved scans need an account. */
  signedIn: boolean;
  onSignIn: () => void;
  onReport: () => void;
  onNewScan: () => void;
}

function Section({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline gap-2 border-b border-ink pb-1.5">
        <span className="font-mono text-[13px] text-steel">{n}</span>
        <h3 className="text-[15px] font-semibold uppercase tracking-wide text-forest">{title}</h3>
      </div>
      {children}
    </section>
  );
}

function CoordinateGrid({ lat, lng }: { lat: number; lng: number }) {
  return (
    <svg viewBox="0 0 200 120" className="mx-auto h-[104px] w-auto max-w-full border border-hair bg-alabaster sm:h-auto sm:w-full" aria-hidden="true">
      <g stroke="#D6DEC7" strokeWidth="0.6">
        {[...Array(11)].map((_, i) => (
          <line key={`v${i}`} x1={i * 20} y1="0" x2={i * 20} y2="120" />
        ))}
        {[...Array(7)].map((_, i) => (
          <line key={`h${i}`} x1="0" y1={i * 20} x2="200" y2={i * 20} />
        ))}
      </g>
      <path d="M0 78 C 40 70, 60 90, 100 74 S 160 56, 200 66" stroke="#9DB58A" strokeWidth="2" fill="none" />
      <g stroke="#B91C1C" strokeWidth="1">
        <line x1="100" y1="0" x2="100" y2="120" strokeDasharray="2 3" />
        <line x1="0" y1="60" x2="200" y2="60" strokeDasharray="2 3" />
        <rect x="94" y="54" width="12" height="12" fill="none" strokeWidth="1.4" />
      </g>
      <circle cx="100" cy="60" r="2.2" fill="#B91C1C" />
      <text x="104" y="10" fontFamily="JetBrains Mono, monospace" fontSize="6.5" fill="#3E4D36">
        {lng.toFixed(4)}
      </text>
      <text x="3" y="57" fontFamily="JetBrains Mono, monospace" fontSize="6.5" fill="#3E4D36">
        {lat.toFixed(4)}
      </text>
      <text x="196" y="116" textAnchor="end" fontFamily="JetBrains Mono, monospace" fontSize="5.5" fill="#6B7A5F">
        GRID 100M · N↑
      </text>
    </svg>
  );
}

function NativeCard({ p }: { p: NativePlant }) {
  return (
    <li className="card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-ink">{p.commonName}</p>
          <p className="font-mono text-[13px] italic text-steel">{p.scientificName}</p>
        </div>
        <span className="shrink-0 border border-moss px-1.5 py-0.5 font-mono text-[12px] tracking-wider text-moss">{p.form.toUpperCase()}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className="border border-hair bg-alabaster px-1.5 py-0.5 font-mono text-[12px] text-steel">☀ {p.sun}</span>
        <span className="border border-hair bg-alabaster px-1.5 py-0.5 font-mono text-[12px] text-steel">◧ {p.soil}</span>
      </div>
      <p className="mt-2 text-[15px] leading-snug text-ink">{p.benefits}</p>
      {p.maintenance && (
        <p className="mt-2 border-t border-hair pt-2 text-[14px] leading-snug text-steel">
          <strong className="font-mono text-[12px] tracking-wider text-forest">CARE // </strong>
          {p.maintenance}
        </p>
      )}
    </li>
  );
}

/** Button on the result screen that jumps to the first "more info" screen. Secondary when a report button is shown. */
function MoreInfoButton({ target, primary, label, short }: { target: number; primary: boolean; label: string; short: string }) {
  const go = usePagerGo();
  return (
    <button
      type="button"
      onClick={() => go(target)}
      className={primary ? 'btn-primary min-h-[52px] w-full text-base max-sm:[@media(max-height:700px)]:min-h-[44px] max-sm:[@media(max-height:700px)]:text-[15px]' : 'btn-outline w-full'}
    >
      <span className="max-sm:[@media(max-height:700px)]:hidden">{label}</span>
      <span className="hidden max-sm:[@media(max-height:700px)]:inline">{short}</span>
    </button>
  );
}

export function DiagnosticReport({ scan, reported, signedIn, onSignIn, onReport, onNewScan }: Props) {
  const { identify, registry, location } = scan;
  const county = currentCounty(useRegistry());
  const conf = identify.best.score;
  const invasive = registry.invasive;
  const ts = new Date(scan.timestamp);
  const live = identify.mode === 'live';
  // Only a real (live) Pl@ntNet identification may become a report: demo and specimen results are for practice.
  const canReport = registry.status === 'invasive' && conf >= REPORT_THRESHOLD && live;

  const banner =
    registry.status === 'invasive'
      ? { text: `INVASIVE — ${county.name.toUpperCase()} LIST`, cls: 'bg-rust' }
      : registry.status === 'native'
        ? { text: 'NATIVE SPECIES', cls: 'bg-moss' }
        : { text: `NOT ON ${county.name.toUpperCase()} INVASIVE LIST`, cls: 'bg-steel' };

  // Screen 1: the identification and the EDDMapS call to action.
  const resultPage = (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8 max-sm:[@media(max-height:700px)]:gap-2 max-sm:[@media(max-height:700px)]:pt-3">
      <div className="card shrink-0 overflow-hidden">
        <div className={`${banner.cls} flex items-center justify-between gap-2 px-4 py-2.5 font-mono text-[13px] font-bold tracking-[0.1em] text-white`}>
          <span className="min-w-0">{banner.text}</span>
          {identify.saved ? (
            <span className="shrink-0 border border-white/70 px-1.5 py-0.5 text-[12px]">✓ SAVED</span>
          ) : !live ? (
            <span className="shrink-0 border border-white/70 px-1.5 py-0.5 text-[12px]">PRACTICE</span>
          ) : null}
        </div>
        <div className="flex gap-3 p-4 max-sm:[@media(max-height:700px)]:p-3">
          <div className="h-24 w-[72px] shrink-0 overflow-hidden border border-hair bg-[#E9EFDC] max-sm:[@media(max-height:700px)]:h-16 max-sm:[@media(max-height:700px)]:w-12">
            {scan.thumbnail ? (
              <img src={scan.thumbnail} alt="" className="h-full w-full object-cover" />
            ) : scan.specimenId ? (
              <SpecimenPhoto id={scan.specimenId as SpecimenId} />
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[22px] font-semibold leading-tight text-ink">{invasive?.commonName ?? registry.native?.commonName ?? identify.best.commonName}</h2>
            <p className="mt-0.5 font-mono text-[15px] italic text-steel">{identify.best.scientificName}</p>
            {identify.best.family && <p className="font-mono text-[13px] text-steel max-sm:[@media(max-height:700px)]:hidden">{identify.best.family}</p>}
          </div>
        </div>
        <div className="border-t border-hair px-4 py-3 max-sm:[@media(max-height:700px)]:py-2">
          <div className="flex items-baseline justify-between">
            <span className="label">Pl@ntNet match</span>
            <span className="font-mono text-lg font-bold text-ink">{(conf * 100).toFixed(1)}%</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full bg-hair" aria-hidden="true">
            <div className={`h-full ${conf >= REPORT_THRESHOLD ? 'bg-forest' : 'bg-steel-light'}`} style={{ width: `${Math.min(100, conf * 100)}%` }} />
          </div>
          <div className="relative mt-0.5 h-4 font-mono text-[12px] text-steel max-sm:[@media(max-height:700px)]:hidden">
            <span className="absolute whitespace-nowrap -translate-x-1/2" style={{ left: '75%' }}>▲ 75% REPORT</span>
          </div>
          {invasive && <p className="mt-2 font-mono text-[13px] font-medium tracking-wider text-rust">{TIER_LABEL[invasive.tier]}</p>}
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-hair px-4 py-2 text-[13px] text-steel">
          <span className="min-w-0 truncate">{location.label}</span>
          <span className="shrink-0 font-mono">{ts.toLocaleTimeString([], { timeStyle: 'short' })}</span>
        </div>
      </div>

      {registry.status === 'invasive' &&
        (canReport && !signedIn ? (
          <div className="card border-l-4 border-l-forest p-3 text-[15px] text-ink">
            <p className="font-mono text-[13px] font-bold tracking-wider text-forest">SIGN IN TO REPORT THIS SIGHTING</p>
            <p className="mt-1 text-steel max-sm:[@media(max-height:700px)]:hidden">Reporting invasive plants and saving scans need a free account.</p>
            <button type="button" onClick={onSignIn} className="btn-primary mt-3 w-full max-sm:[@media(max-height:700px)]:mt-2">
              Sign In or Create Account
            </button>
          </div>
        ) : registry.status === 'invasive' && conf >= REPORT_THRESHOLD && !live ? (
          <div className="card border-l-4 border-l-steel p-3 text-[15px] text-ink">
            <p className="font-mono text-[13px] font-bold tracking-wider text-steel">PRACTICE RESULT — NOT REPORTABLE</p>
            <p className="mt-1 text-steel max-sm:[@media(max-height:700px)]:hidden">This was a demo or test specimen result, not a real identification. Scan a real plant to report it.</p>
          </div>
        ) : canReport ? (
          reported ? (
            <div className="card border-moss p-3 font-mono text-[13px] text-moss">✓ EDDMAPS REPORT PREPARED FOR THIS SCAN — SEE FIELD LOG</div>
          ) : (
            <button type="button" onClick={onReport} className="btn-rust min-h-[56px] w-full text-base">
              Report to EDDMapS →
            </button>
          )
        ) : (
          <div className="card border-l-4 border-l-steel p-3 text-[15px] text-ink">
            <p className="font-mono text-[13px] font-bold tracking-wider text-steel">CONFIDENCE BELOW 75% — REPORT LOCKED</p>
            <p className="mt-1 text-steel max-sm:[@media(max-height:700px)]:hidden">Retake a closer photo showing leaves plus flowers or fruit before reporting to EDDMapS.</p>
          </div>
        ))}

      {/* Short phones: the two buttons side by side, with shorter labels, so the screen still fits. */}
      <div className="mt-auto grid gap-2 max-sm:[@media(max-height:700px)]:grid-cols-2">
        <MoreInfoButton
          target={1}
          primary={registry.status === 'invasive' && !(canReport && signedIn && !reported)}
          label={
            registry.status === 'invasive'
              ? 'How to remove it safely →'
              : registry.status === 'native'
                ? 'Why to keep it, and what grows well with it →'
                : 'What this result means →'
          }
          short="Details →"
        />
        <button type="button" onClick={onNewScan} className="btn-outline w-full">
          <span className="max-sm:[@media(max-height:700px)]:hidden">Scan Another Plant</span>
          <span className="hidden max-sm:[@media(max-height:700px)]:inline">New scan</span>
        </button>
      </div>
      <div className="text-center">
        <PoweredByPlantNet />
      </div>
    </div>
  );

  // Screen 2: the verification receipt.
  const receiptPage = (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8">
      <Section n="✓" title="Verification Receipt">
        <VerificationReceipt phase="done" identify={identify} registry={registry} />
      </Section>
    </div>
  );

  // Screen 3: where and when the sighting was recorded.
  const locationPage = (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8">
      <Section n="A" title="Location Spotted">
        <div className="card p-3">
          <CoordinateGrid lat={location.lat} lng={location.lng} />
          <dl className="mt-3 divide-y divide-hair text-[15px]">
            <div className="flex justify-between py-1.5">
              <dt className="label self-center">Lat</dt>
              <dd className="font-mono">{formatLat(location.lat)}</dd>
            </div>
            <div className="flex justify-between py-1.5">
              <dt className="label self-center">Long</dt>
              <dd className="font-mono">{formatLng(location.lng)}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="label self-center">Site</dt>
              <dd className="text-right">{location.label}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="label self-center">Service area</dt>
              <dd className="text-right">{county.name}, {county.state}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="label self-center">Timestamp</dt>
              <dd className="text-right font-mono text-[13px]">{ts.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</dd>
            </div>
          </dl>
        </div>
      </Section>
    </div>
  );

  // Everything after the result screen, in the order a person needs it: what it is, why it matters, how to remove it,
  // what to plant instead, and why that helps biodiversity. Receipt and location come last.
  const middle: { title: string; node: ReactNode }[] = [];
  const SCREEN = 'flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8';
  const bullets = (items: string[], color: string) => (
    <ul className="space-y-2">
      {items.map((t) => (
        <li key={t} className="flex gap-2 text-[15px] leading-snug text-ink">
          <span className={`mt-2 h-1.5 w-1.5 shrink-0 ${color}`} />
          {t}
        </li>
      ))}
    </ul>
  );
  const again = (
    <button type="button" onClick={onNewScan} className="btn-outline mt-auto w-full">
      Scan Another Plant
    </button>
  );

  if (invasive) {
    const steps = invasive.eradication;
    const replacements = getReplacements(invasive).slice(0, 3);
    const cons = invasive.cons ?? [];
    const pros = invasive.pros ?? [];

    middle.push({
      title: 'About it',
      node: (
        <div className={SCREEN}>
          <Section n="1" title="What it is">
            <div className="card divide-y divide-hair">
              <div className="p-3">
                <p className="label">Native range</p>
                <p className="mt-0.5 font-medium italic text-ink">{invasive.origin}</p>
                <p className="mt-1 text-[15px] text-steel">{invasive.introduced}</p>
              </div>
              <div className="p-3">
                <p className="label">Where it grows in {county.name}</p>
                <p className="mt-0.5 text-[15px] text-ink">{invasive.habitat}</p>
              </div>
              <div className="p-3">
                <p className="label">How to recognise it</p>
                <p className="mt-0.5 text-[15px] leading-snug text-ink">{invasive.identification}</p>
              </div>
            </div>
          </Section>
        </div>
      ),
    });
    if (invasive.spread || pros.length) {
      middle.push({
        title: 'How it spreads',
        node: (
          <div className={SCREEN}>
            <Section n="2" title="How it spreads">
              {invasive.spread && <p className="card p-3 text-[15px] leading-snug text-ink">{invasive.spread}</p>}
              {pros.length > 0 && (
                <div className="card mt-2 p-3">
                  <p className="label">Why people planted it</p>
                  <div className="mt-1.5">{bullets(pros, 'bg-steel-light')}</div>
                </div>
              )}
            </Section>
          </div>
        ),
      });
    }
    middle.push({
      title: 'Impact',
      node: (
        <div className={SCREEN}>
          <Section n="3" title="Why it matters">
            <div className="card p-3">
              <p className="label">Threat to local ecosystems</p>
              <div className="mt-1.5">{bullets(invasive.impact, 'bg-rust')}</div>
            </div>
          </Section>
        </div>
      ),
    });
    if (cons.length > 0) {
      middle.push({
        title: 'Downsides',
        node: (
          <div className={SCREEN}>
            <Section n="3" title="Other downsides">
              <div className="card p-3">
                <p className="label">For people, property and the economy</p>
                <div className="mt-1.5">{bullets(cons, 'bg-rust')}</div>
              </div>
            </Section>
          </div>
        ),
      });
    }
    // One small section per step (heading and timing with the first) so the Pager fits as many as the screen holds.
    const stepCard = (st: string, i: number) => (
      <div className="card flex gap-3 p-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center bg-forest font-mono text-[13px] text-white">{String(i + 1).padStart(2, '0')}</span>
        <span className="text-[15px] leading-snug text-ink">{st}</span>
      </div>
    );
    middle.push({
      title: 'Remove it',
      node: (
        <div className={SCREEN}>
          <Section n="4" title="How to remove it safely">
            <div className="card border-l-4 border-l-forest p-3">
              <p className="label">Best timing</p>
              <p className="mt-0.5 text-[15px] text-ink">{invasive.bestTiming}</p>
            </div>
          </Section>
        </div>
      ),
    });
    steps.forEach((st, i) => {
      middle.push({ title: 'Remove it', node: <div className={SCREEN}>{stepCard(st, i)}</div> });
    });
    middle.push({
      title: 'Disposal',
      node: (
        <div className={SCREEN}>
          <Section n="5" title="Disposal & safety">
            <div className="card flex gap-3 border-rust/40 bg-rust-50 p-3">
              <span className="text-[15px] leading-snug text-ink">
                <strong className="block font-mono text-[13px] tracking-wider text-rust">{county.name.toUpperCase()} DISPOSAL RULE</strong>
                {invasive.disposal}
              </span>
            </div>
            {invasive.safety && (
              <p className="mt-2 border border-hair bg-white p-3 text-[15px] leading-snug text-steel">
                <strong className="font-mono tracking-wider text-ink">SAFETY // </strong>
                {invasive.safety}
              </p>
            )}
          </Section>
        </div>
      ),
    });
    replacements.forEach((p, gi) => {
      const card = (
        <ul>
          <NativeCard p={p} />
        </ul>
      );
      middle.push({
        title: 'Plant instead',
        node: <div className={SCREEN}>{gi === 0 ? <Section n="6" title="Native plants to use instead">{card}</Section> : card}</div>,
      });
    });
    middle.push({
      title: 'Biodiversity',
      node: (
        <div className={SCREEN}>
          <Section n="7" title="How natives help biodiversity">
            <div className="card border-l-4 border-l-moss p-3 text-[15px] leading-snug text-ink">
              {invasive.biodiversity ??
                'Native plants feed the insects, birds and other wildlife that evolved alongside them. Replacing an invasive plant with natives brings that food web back.'}
            </div>
            {replacements.length > 0 && (
              <p className="mt-2 text-[14px] leading-snug text-steel">
                Good choices for this spot: {replacements.map((r) => r.commonName).join(', ')}.
              </p>
            )}
          </Section>
          {again}
        </div>
      ),
    });
  } else if (registry.status === 'native' && registry.native) {
    middle.push(
      {
        title: 'Native',
        node: (
          <div className={SCREEN}>
            <Section n="1" title="Native status">
              <div className="card border-l-4 border-l-moss p-3 text-[15px] leading-snug text-ink">
                <p className="font-mono text-[13px] font-bold tracking-wider text-moss">NO REMOVAL NEEDED — KEEP & PROTECT</p>
                <p className="mt-1">
                  {registry.native.commonName} is native to Illinois and is not on the {county.name} invasive list. {registry.native.benefits}
                </p>
              </div>
              {registry.native.maintenance && <NativeCard p={registry.native} />}
            </Section>
          </div>
        ),
      },
      {
        title: 'Companions',
        node: (
          <div className={SCREEN}>
            <Section n="2" title="Good companions">
              <ul className="space-y-2">
                {nativeSuggestions()
                  .filter((p) => p.id !== registry.native?.id)
                  .slice(0, 2)
                  .map((p) => (
                    <NativeCard key={p.id} p={p} />
                  ))}
              </ul>
            </Section>
            {again}
          </div>
        ),
      },
    );
  } else {
    middle.push({
      title: 'Not listed',
      node: (
        <div className={SCREEN}>
          <Section n="1" title="List result">
            <div className="card p-3 text-[15px] leading-snug text-ink">
              This species is not on the {county.name} invasive list used by this app. No report is needed. If you believe it is spreading
              aggressively, retake the photo or check with your county forest preserve district.
            </div>
          </Section>
          {again}
        </div>
      ),
    });
  }

  const pages: ReactNode[] = [resultPage, ...middle.map((m) => m.node), receiptPage, locationPage];
  const titles = ['Result', ...middle.map((m) => m.title), 'Receipt', 'Location'];

  // The result screen stands alone: its actions stay at the bottom, and nothing else competes with the answer.
  return <Pager pages={pages} titles={titles} solo={[0]} />;
}
