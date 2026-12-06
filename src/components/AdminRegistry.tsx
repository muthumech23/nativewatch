import { useState, type ReactNode } from 'react';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';
import { NATIVE_PLANTS, TIER_LABEL } from '../data/lakeCountyDatabase';
import { adminApi, type ManagedSpecies, type SavedScan, type SpeciesInput } from '../services/adminApi';
import { Banner, ConfirmButton, SectionHead } from './AdminParts';
import { SCREEN, errMsg, fmt, useLoad } from '../lib/adminHelpers';

// ---------------------------------------------------------------------------
// Invasive plant list
// ---------------------------------------------------------------------------

/** The form keeps list fields as text, one item per line. */
interface Draft {
  id: string | null;
  scientificName: string;
  commonName: string;
  family: string;
  tier: 1 | 2 | 3;
  active: boolean;
  synonyms: string;
  habitat: string;
  origin: string;
  introduced: string;
  identification: string;
  bestTiming: string;
  impact: string;
  eradication: string;
  disposal: string;
  safety: string;
  replacements: string[];
}

const EMPTY: Draft = {
  id: null,
  scientificName: '',
  commonName: '',
  family: '',
  tier: 1,
  active: true,
  synonyms: '',
  habitat: '',
  origin: '',
  introduced: '',
  identification: '',
  bestTiming: '',
  impact: '',
  eradication: '',
  disposal: '',
  safety: '',
  replacements: [],
};

const toDraft = (s: ManagedSpecies): Draft => ({
  id: s.id,
  scientificName: s.scientificName,
  commonName: s.commonName,
  family: s.family ?? '',
  tier: s.tier,
  active: s.active,
  synonyms: (s.synonyms ?? []).join('\n'),
  habitat: s.habitat ?? '',
  origin: s.origin ?? '',
  introduced: s.introduced ?? '',
  identification: s.identification ?? '',
  bestTiming: s.bestTiming ?? '',
  impact: (s.impact ?? []).join('\n'),
  eradication: (s.eradication ?? []).join('\n'),
  disposal: s.disposal ?? '',
  safety: s.safety ?? '',
  replacements: s.replacements ?? [],
});

const toLines = (t: string) =>
  t
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);

const toInput = (d: Draft): SpeciesInput => ({
  scientificName: d.scientificName.trim(),
  commonName: d.commonName.trim(),
  tier: d.tier,
  family: d.family.trim(),
  synonyms: toLines(d.synonyms),
  habitat: d.habitat.trim(),
  origin: d.origin.trim(),
  introduced: d.introduced.trim(),
  identification: d.identification.trim(),
  bestTiming: d.bestTiming.trim(),
  impact: toLines(d.impact),
  eradication: toLines(d.eradication),
  disposal: d.disposal.trim(),
  safety: d.safety.trim(),
  replacements: d.replacements,
  active: d.active,
});

const PER_PAGE = 5;

export function SpeciesPanel({ onChanged }: { onChanged: () => void }) {
  const { data, error, reload } = useLoad(adminApi.species);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: 'error' | 'ok' }>({ text: '', tone: 'ok' });

  function done(text: string) {
    setDraft(null);
    setMsg({ text, tone: 'ok' });
    reload();
    onChanged();
  }

  if (draft) {
    return <SpeciesForm draft={draft} onCancel={() => setDraft(null)} onSaved={done} />;
  }

  const species = data?.species ?? [];
  const activeCount = species.filter((s) => s.active).length;
  const groups = chunk(species, PER_PAGE);

  const head = (
    <div key="head" className={SCREEN}>
      <Banner text={error} />
      <Banner text={msg.text} tone={msg.tone} />
      <div className="card border-l-4 border-l-moss p-3">
        <p className="label">Lake County invasive list</p>
        <p className="mt-0.5 text-[15px] text-ink">
          <strong className="font-mono">{activeCount}</strong> active species{species.length > activeCount ? `, ${species.length - activeCount} paused` : ''}.
          Every scan is checked against the active species.
        </p>
        {data && <p className="mt-1 font-mono text-[12px] text-steel">LAST UPDATED {data.revision}</p>}
      </div>
      <button type="button" className="btn-primary w-full" onClick={() => setDraft({ ...EMPTY })}>
        + Add Invasive Species
      </button>
      <p className="text-[13px] leading-snug text-steel">
        Tap a species on the next pages to edit it. Pause a species to take it off the list without losing its details.
      </p>
    </div>
  );

  const pages = groups.map((group, gi) => (
    <div key={`sp-${gi}`} className={SCREEN}>
      <SectionHead title="Species" right={`${gi * PER_PAGE + 1}–${gi * PER_PAGE + group.length} OF ${species.length}`} />
      {species.length === 0 ? (
        <p className="card p-4 text-[15px] text-steel">No species yet. Add the first one.</p>
      ) : (
        <ul className="card divide-y divide-hair">
          {group.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setDraft(toDraft(s))} className="flex min-h-[60px] w-full items-center gap-3 px-3 py-2 text-left active:bg-forest-50">
                <span className="w-7 shrink-0 font-mono text-[13px] font-bold text-rust">T{s.tier}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] font-medium ${s.active ? 'text-ink' : 'text-steel-light line-through'}`}>{s.commonName}</span>
                  <span className="block truncate font-mono text-[13px] italic text-steel">{s.scientificName}</span>
                </span>
                {!s.active && <span className="shrink-0 border border-hair px-1.5 py-0.5 font-mono text-[11px] text-steel">PAUSED</span>}
                <span className="font-mono text-[15px] text-steel">→</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  ));

  return <Pager pages={[head, ...pages]} titles={['Overview', ...groups.map((_, i) => `Species ${i + 1}`)]} />;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

const AREA = 'field min-h-[72px] py-2 leading-snug';

function SpeciesForm({ draft: initial, onCancel, onSaved }: { draft: Draft; onCancel: () => void; onSaved: (msg: string) => void }) {
  const [d, setD] = useState<Draft>(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const text = (k: 'scientificName' | 'commonName' | 'family') => (
    <input className="field" value={d[k]} onChange={(e) => set(k, e.target.value)} maxLength={120} />
  );
  const area = (k: 'synonyms' | 'habitat' | 'origin' | 'introduced' | 'identification' | 'bestTiming' | 'impact' | 'eradication' | 'disposal' | 'safety', rows = 3) => (
    <textarea className={AREA} rows={rows} value={d[k]} onChange={(e) => set(k, e.target.value)} />
  );

  async function save() {
    if (!/^\S+ \S+/.test(d.scientificName.trim()) || !d.commonName.trim()) {
      setError('A scientific name (Genus species) and a common name are required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const input = toInput(d);
      if (d.id) await adminApi.updateSpecies(d.id, input);
      else await adminApi.addSpecies(input);
      onSaved(`${input.commonName} ${d.id ? 'updated' : 'added'}.`);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!d.id) return;
    setBusy(true);
    try {
      await adminApi.deleteSpecies(d.id);
      onSaved(`${d.commonName} removed from the list.`);
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  const natives = Object.values(NATIVE_PLANTS).sort((a, b) => a.commonName.localeCompare(b.commonName));

  const pages: ReactNode[] = [
    <div key="basics" className={SCREEN}>
      <Field label="Scientific name (Genus species)">{text('scientificName')}</Field>
      <Field label="Common name">{text('commonName')}</Field>
      <Field label="Family">{text('family')}</Field>
      <div>
        <span className="label">Priority tier</span>
        <div className="mt-1 grid grid-cols-3 border border-hair" role="radiogroup">
          {([1, 2, 3] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={d.tier === t}
              onClick={() => set('tier', t)}
              className={`min-h-[44px] border-r border-hair text-[15px] last:border-r-0 ${d.tier === t ? 'bg-forest text-white' : 'bg-white text-ink'}`}
            >
              Tier {t}
            </button>
          ))}
        </div>
        <p className="mt-1 font-mono text-[12px] text-rust">{TIER_LABEL[d.tier]}</p>
      </div>
      <div className="grid grid-cols-2 border border-hair" role="radiogroup" aria-label="Status">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={d.active === v}
            onClick={() => set('active', v)}
            className={`min-h-[44px] border-r border-hair text-[15px] last:border-r-0 ${d.active === v ? 'bg-forest text-white' : 'bg-white text-ink'}`}
          >
            {v ? 'Active' : 'Paused'}
          </button>
        ))}
      </div>
    </div>,
    <div key="id" className={SCREEN}>
      <Field label="Other scientific names (one per line)">{area('synonyms', 2)}</Field>
      <Field label="How to identify it">{area('identification', 4)}</Field>
      <Field label="Habitat in Lake County">{area('habitat', 2)}</Field>
    </div>,
    <div key="origin" className={SCREEN}>
      <Field label="Native range">{area('origin', 2)}</Field>
      <Field label="How it was introduced">{area('introduced', 2)}</Field>
      <Field label="Ecological impact (one point per line)">{area('impact', 4)}</Field>
    </div>,
    <div key="control" className={SCREEN}>
      <Field label="Best time to remove">{area('bestTiming', 2)}</Field>
      <Field label="Removal steps (one step per line)">{area('eradication', 6)}</Field>
    </div>,
    <div key="disposal" className={SCREEN}>
      <Field label="Disposal">{area('disposal', 4)}</Field>
      <Field label="Safety notes (optional)">{area('safety', 3)}</Field>
    </div>,
    <div key="natives" className={SCREEN}>
      <SectionHead title="Native replacements" right={`${d.replacements.length} CHOSEN`} />
      <div className="flex flex-wrap gap-1.5">
        {natives.map((n) => {
          const on = d.replacements.includes(n.id);
          return (
            <button
              key={n.id}
              type="button"
              aria-pressed={on}
              onClick={() => set('replacements', on ? d.replacements.filter((x) => x !== n.id) : [...d.replacements, n.id].slice(0, 6))}
              className={`min-h-[36px] border px-2 text-[13px] ${on ? 'border-moss bg-moss text-white' : 'border-hair bg-white text-ink'}`}
            >
              {n.commonName}
            </button>
          );
        })}
      </div>
      <p className="text-[13px] text-steel">Up to 6. The first three are shown with each scan result.</p>
      {d.id && (
        <div className="mt-auto flex">
          <ConfirmButton label="Remove species from list" confirmLabel="Remove" onConfirm={remove} />
        </div>
      )}
    </div>,
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-hair px-4 py-2">
        <button type="button" className="btn-outline px-3 text-[13px]" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold text-forest">{d.id ? d.commonName || 'Edit species' : 'New species'}</p>
        <button type="button" className="btn-primary px-3 text-[13px]" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      {error && (
        <p role="alert" className="mx-4 mt-2 border border-rust bg-rust-50 p-2 text-[13px] text-rust">
          {error}
        </p>
      )}
      <Pager pages={pages} titles={['Basics', 'Identify', 'Origin', 'Removal', 'Disposal', 'Natives']} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Community scans
// ---------------------------------------------------------------------------

const STATUS_DOT: Record<SavedScan['registryStatus'], string> = { invasive: 'bg-rust', native: 'bg-moss', unlisted: 'bg-steel-light' };

export function CommunityScansPanel() {
  const { data, error } = useLoad(adminApi.communityScans);
  const [filter, setFilter] = useState<'invasive' | 'all'>('invasive');
  const scans = (data?.scans ?? []).filter((s) => filter === 'all' || s.registryStatus === 'invasive');
  const groups = chunk(scans, 5);

  const head = (
    <div key="head" className={SCREEN}>
      <Banner text={error} />
      <SectionHead title="Community scans" right="SIGNED-IN, LIVE ONLY" />
      <div className="card grid grid-cols-3 divide-x divide-hair text-center">
        {(['invasive', 'native', 'unlisted'] as const).map((k) => (
          <div key={k} className="p-3">
            <p className={`font-mono text-xl font-bold ${k === 'invasive' ? 'text-rust' : k === 'native' ? 'text-moss' : 'text-ink'}`}>{data?.counts[k] ?? '—'}</p>
            <p className="label mt-0.5">{k}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 border border-hair" role="radiogroup" aria-label="Show">
        {(['invasive', 'all'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={filter === v}
            onClick={() => setFilter(v)}
            className={`min-h-[44px] border-r border-hair text-[15px] last:border-r-0 ${filter === v ? 'bg-forest text-white' : 'bg-white text-ink'}`}
          >
            {v === 'invasive' ? 'Invasive only' : 'All scans'}
          </button>
        ))}
      </div>
      <p className="text-[13px] leading-snug text-steel">
        Each scan was checked on the server against the invasive list at the time it was made. Showing the latest 100.
      </p>
    </div>
  );

  const pages = groups.map((group, gi) => (
    <div key={`sc-${gi}`} className={SCREEN}>
      {scans.length === 0 ? (
        <p className="card p-4 text-[15px] text-steel">No scans to show yet.</p>
      ) : (
        <ul className="card divide-y divide-hair">
          {group.map((s) => (
            <li key={s.id} className="flex gap-3 px-3 py-2.5">
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 ${STATUS_DOT[s.registryStatus]}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium text-ink">
                  {s.commonName} <span className="font-mono text-[12px] text-steel">{(s.score * 100).toFixed(0)}%</span>
                </p>
                <p className="truncate font-mono text-[12px] italic text-steel">{s.scientificName}</p>
                <p className="truncate font-mono text-[12px] text-steel-light">
                  {fmt(s.createdAt).toUpperCase()} · {s.observer ?? '—'}
                  {s.site ? ` · ${s.site}` : ''}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  ));

  return <Pager pages={[head, ...pages]} titles={['Summary', ...groups.map((_, i) => `Scans ${i + 1}`)]} />;
}
