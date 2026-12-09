import { useEffect, useState, type ReactNode } from 'react';
import { adminApi, serverAvailable } from '../services/adminApi';
import { WORKFLOW_STEPS } from './WorkflowGuide';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';
import { REGISTRY_META, TIER_LABEL, currentCounty, useRegistry } from '../data/lakeCountyDatabase';
import { DEMO_FALLBACK, PLANTNET_ENDPOINT, getKeySource, setApiKey } from '../services/plantnetService';

interface Props {
  onStartScanning: () => void;
  onOpenAdmin: () => void;
  /** The Admin page is only listed for owner and admin accounts. */
  isAdmin: boolean;
}

/** Species per Pager section. Small sections let the Pager fit as many as each phone's screen holds. */
const REGISTRY_PER_PAGE = 3;

export function GuideView({ onStartScanning, onOpenAdmin, isAdmin }: Props) {
  const [server, setServer] = useState<{ online: boolean; source: 'admin' | 'env' | 'none' } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const online = await serverAvailable();
      const cfg = online ? await adminApi.config().catch(() => null) : null;
      if (alive) setServer({ online, source: cfg?.plantnet.source ?? 'none' });
    })();
    return () => {
      alive = false;
    };
  }, []);
  const serverManaged = server?.online === true;
  const [open, setOpen] = useState<string | null>(null);
  const [keySource, setKeySource] = useState(getKeySource());
  const [keyDraft, setKeyDraft] = useState('');
  const [showKeyForm, setShowKeyForm] = useState(false);

  const registry = useRegistry();
  const county = currentCounty(registry);
  const sorted = [...registry.invasives].sort((a, b) => a.tier - b.tier || a.commonName.localeCompare(b.commonName));
  const registryGroups = chunk(sorted, REGISTRY_PER_PAGE);

  // The five-step field briefing: one section per step (title on the first), then the way in. The Pager's own Back /
  // Next moves through them, so there is only one set of page controls on screen.
  const briefing: ReactNode[] = [
    ...WORKFLOW_STEPS.map((step, i) => (
      <div key={step.n} className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
        {i === 0 && (
          <>
            <p className="label">Field Briefing</p>
            <h1 className="mb-3 mt-1 text-[22px] font-semibold tracking-tight text-forest">How It Works</h1>
          </>
        )}
        <div className="card flex gap-3 p-3">
          <span className="shrink-0 text-forest [&_svg]:h-9 [&_svg]:w-9">{step.icon}</span>
          <div className="min-w-0">
            <p className="font-mono text-[12px] tracking-wider text-steel">STEP {step.n} / 05</p>
            <h2 className="text-[17px] font-semibold text-forest">{step.title}</h2>
            <p className="mt-1 text-[15px] leading-snug text-ink">{step.body}</p>
            <p className="mt-1.5 border-l-2 border-forest pl-2.5 text-[15px] leading-snug text-steel">{step.detail}</p>
          </div>
        </div>
      </div>
    )),
    <div key="start" className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      <button type="button" className="btn-primary w-full" onClick={onStartScanning}>
        Start Scanning →
      </button>
    </div>,
  ];

  // Screens 2+: the registry in small sections (the heading and tier key only on the first). Tap a row to read its
  // identification and timing.
  const registryPages: ReactNode[] = registryGroups.map((group, pageIdx) => (
    <div key={pageIdx} className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      {pageIdx === 0 && (
        <>
      <div className="mb-2 flex items-end justify-between border-b border-ink pb-1.5">
        <h2 className="text-[15px] font-semibold uppercase tracking-wide text-forest">{county.name} Invasive List</h2>
        <span className="font-mono text-[12px] text-steel">{registry.invasives.length} SPECIES</span>
      </div>
      <p className="mb-2 text-[13px] leading-snug text-steel">
        <span className="font-mono font-bold text-rust">T1</span> eradicate first ·{' '}
        <span className="font-mono font-bold text-rust">T2</span> contain and remove ·{' '}
        <span className="font-mono font-bold text-rust">T3</span> monitor and replace
      </p>
        </>
      )}
      <ul className="card divide-y divide-hair">
        {group.map((e) => {
          const expanded = open === e.id;
          return (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => setOpen(expanded ? null : e.id)}
                aria-expanded={expanded}
                className="flex min-h-[60px] w-full items-center gap-3 px-3 py-2 text-left"
              >
                <span className="w-7 shrink-0 font-mono text-[13px] font-bold text-rust">T{e.tier}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-ink">{e.commonName}</span>
                  <span className="block font-mono text-[13px] italic text-steel">{e.scientificName}</span>
                </span>
                <span className="font-mono text-[15px] text-steel">{expanded ? '−' : '+'}</span>
              </button>
              {expanded && (
                <div className="space-y-2 border-t border-dashed border-hair bg-alabaster px-3 py-3 text-[15px] leading-snug">
                  <p className="font-mono text-[12px] tracking-wider text-rust">{TIER_LABEL[e.tier]}</p>
                  <p>
                    <span className="label">Origin </span>
                    <span className="italic">{e.origin}</span>
                  </p>
                  <p>
                    <span className="label">Look for </span>
                    {e.identification}
                  </p>
                  <p>
                    <span className="label">Best timing </span>
                    {e.bestTiming}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  ));
  const registryNote = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      <p className="text-[13px] leading-snug text-steel">
          Maintained by our community admins, starting from: {REGISTRY_META.compiledFrom.join('; ')}.{' '}
          {registry.source === 'server' ? `Last updated ${registry.revision}.` : 'Offline copy — connect to see the latest list.'} This is a
          field reference — confirm herbicide plans with your county forest preserve district or a licensed applicator.
      </p>
    </div>
  );

  // Screen: how this copy reaches the identification service.
  const connection = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      <div className="mb-2 border-b border-ink pb-1.5">
        <h2 className="text-[15px] font-semibold uppercase tracking-wide text-forest">Pl@ntNet Connection</h2>
      </div>
      <div className="card divide-y divide-hair">
        <div className="flex items-center justify-between p-3">
          <span className="label">Status</span>
          {serverManaged ? (
            <span className={`font-mono text-[13px] font-bold ${server?.source === 'none' ? 'text-steel' : 'text-moss'}`}>
              {server?.source === 'admin' ? 'ADMIN-MANAGED KEY' : server?.source === 'env' ? 'SERVER ENV KEY' : DEMO_FALLBACK ? 'NO KEY · DEMO MODE' : 'NOT SET UP'}
            </span>
          ) : !DEMO_FALLBACK ? (
            <span className="font-mono text-[13px] font-bold text-steel">{server ? 'SERVER UNREACHABLE' : 'CHECKING…'}</span>
          ) : (
            <span className={`font-mono text-[13px] font-bold ${keySource === 'none' ? 'text-steel' : 'text-moss'}`}>
              {keySource === 'env' ? 'KEY FROM ENV' : keySource === 'local' ? 'KEY ON DEVICE' : 'OFFLINE DEMO MODE'}
            </span>
          )}
        </div>
        {serverManaged && (
          <div className="p-3 text-[15px] leading-snug text-ink">
            Scans go through the NativeWatch server, which holds the Pl@ntNet key. Keys are managed by the project’s admins — nothing is stored on this
            phone.
          </div>
        )}
        {!serverManaged && !DEMO_FALLBACK && server && (
          <div className="p-3 text-[15px] leading-snug text-ink">
            The NativeWatch server can’t be reached right now, so plants can’t be identified. Check your connection and try again. The invasive plant
            list on this screen still works offline.
          </div>
        )}
        <div className={`p-3 text-[15px] leading-snug text-ink ${serverManaged || !DEMO_FALLBACK ? 'hidden' : ''}`}>
          Photos are sent to <span className="break-all font-mono text-[13px]">{PLANTNET_ENDPOINT}</span> when a{' '}
          <span className="font-mono text-[13px]">PLANTNET_API_KEY</span> is configured. Without one — or where this page can’t reach the API
          — scans of your own photos return a labelled demo result so you can try the full workflow. Field Test Specimens always use
          reference results.
        </div>
        {DEMO_FALLBACK && keySource !== 'env' && !serverManaged && (
          <div className="p-3">
            {showKeyForm ? (
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  setApiKey(keyDraft);
                  setKeySource(getKeySource());
                  setKeyDraft('');
                  setShowKeyForm(false);
                }}
                className="space-y-2"
              >
                <input
                  className="field font-mono"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="Paste Pl@ntNet API key"
                  autoComplete="off"
                  spellCheck={false}
                />
                <p className="text-[13px] text-steel">Stored only in this browser. Get a free key at my.plantnet.org.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="btn-outline" onClick={() => setShowKeyForm(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary">
                    Save Key
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2">
                <button type="button" className="btn-outline w-full" onClick={() => setShowKeyForm(true)}>
                  {keySource === 'local' ? 'Replace API Key' : 'Add Pl@ntNet API Key'}
                </button>
                {keySource === 'local' && (
                  <button
                    type="button"
                    className="btn w-full border-transparent font-mono text-[13px] text-rust"
                    onClick={() => {
                      setApiKey('');
                      setKeySource(getKeySource());
                    }}
                  >
                    REMOVE KEY
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  // Screen: admin (admins only).
  const admin = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      <div className="mb-2 border-b border-ink pb-1.5">
        <h2 className="text-[15px] font-semibold uppercase tracking-wide text-forest">Admin</h2>
      </div>
      <div className="card p-3 text-[15px] leading-snug text-ink">
        Admins manage the county invasive lists, review community scans, manage the Pl@ntNet API keys and see the activity log.
      </div>
      <div className="mt-3">
        <button type="button" className="btn-primary w-full" onClick={onOpenAdmin}>
          Open Admin
        </button>
      </div>
    </div>
  );

  const pages = [...briefing, ...registryPages, registryNote, connection, ...(isAdmin ? [admin] : [])];
  const titles = [...briefing.map(() => 'How it works'), ...registryGroups.map(() => 'Invasive list'), 'Invasive list', 'Connection', ...(isAdmin ? ['Admin'] : [])];
  // Each topic (how it works, the invasive list, the connection, admin) starts on a fresh screen.
  const topicStarts = [briefing.length, briefing.length + registryPages.length + 1, briefing.length + registryPages.length + 2];
  return <Pager pages={pages} titles={titles} breaks={topicStarts} />;
}
