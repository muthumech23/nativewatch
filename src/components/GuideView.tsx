import { useEffect, useState, type ReactNode } from 'react';
import { adminApi, serverAvailable } from '../services/adminApi';
import { WorkflowGuide } from './WorkflowGuide';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';
import { REGISTRY_META, TIER_LABEL, currentCounty, useRegistry } from '../data/lakeCountyDatabase';
import { PLANTNET_ENDPOINT, getKeySource, setApiKey } from '../services/plantnetService';

interface Props {
  onStartScanning: () => void;
  onOpenAdmin: () => void;
  /** The Admin page is only listed for owner and admin accounts. */
  isAdmin: boolean;
}

const REGISTRY_PER_PAGE = 5;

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

  // Screen 1: the five-step field briefing.
  const briefing = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      <p className="label">Field Briefing</p>
      <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-forest">How It Works</h1>
      <div className="mt-3">
        <WorkflowGuide onFinish={onStartScanning} />
      </div>
    </div>
  );

  // Screens 2+: the registry, five species per screen. Tap a row to read its identification and timing.
  const registryPages: ReactNode[] = registryGroups.map((group, pageIdx) => (
    <div key={pageIdx} className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      <div className="mb-2 flex items-end justify-between border-b border-ink pb-1.5">
        <h2 className="text-[15px] font-semibold uppercase tracking-wide text-forest">{county.name} Invasive List</h2>
        <span className="font-mono text-[12px] text-steel">{registry.invasives.length} SPECIES</span>
      </div>
      <p className="mb-2 text-[13px] leading-snug text-steel">
        <span className="font-mono font-bold text-rust">T1</span> eradicate first ·{' '}
        <span className="font-mono font-bold text-rust">T2</span> contain and remove ·{' '}
        <span className="font-mono font-bold text-rust">T3</span> monitor and replace
      </p>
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
      {pageIdx === registryGroups.length - 1 && (
        <p className="mt-2 text-[13px] leading-snug text-steel">
          Maintained by our community admins, starting from: {REGISTRY_META.compiledFrom.join('; ')}.{' '}
          {registry.source === 'server' ? `Last updated ${registry.revision}.` : 'Offline copy — connect to see the latest list.'} This is a
          field reference — confirm herbicide plans with your county forest preserve district or a licensed applicator.
        </p>
      )}
    </div>
  ));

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
              {server?.source === 'admin' ? 'ADMIN-MANAGED KEY' : server?.source === 'env' ? 'SERVER ENV KEY' : 'NO KEY · DEMO MODE'}
            </span>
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
        <div className={`p-3 text-[15px] leading-snug text-ink ${serverManaged ? 'hidden' : ''}`}>
          Photos are sent to <span className="break-all font-mono text-[13px]">{PLANTNET_ENDPOINT}</span> when a{' '}
          <span className="font-mono text-[13px]">PLANTNET_API_KEY</span> is configured. Without one — or where this page can’t reach the API
          — scans of your own photos return a labelled demo result so you can try the full workflow. Field Test Specimens always use
          reference results.
        </div>
        {keySource !== 'env' && !serverManaged && (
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

  const pages = [briefing, ...registryPages, connection, ...(isAdmin ? [admin] : [])];
  const titles = ['Briefing', ...registryGroups.map((_, i) => `Registry ${i + 1}`), 'Connection', ...(isAdmin ? ['Admin'] : [])];
  return <Pager pages={pages} titles={titles} />;
}
