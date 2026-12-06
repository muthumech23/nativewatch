import { useState, type ReactNode } from 'react';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';
import { TIER_LABEL, useRegistry } from '../data/lakeCountyDatabase';
import { adminApi, type LlmSpend, type ManagedNative, type ManagedSpecies, type NativeInput, type SavedScan, type SpeciesInput } from '../services/adminApi';
import type { County } from '../types';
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
  spread: string;
  pros: string;
  cons: string;
  biodiversity: string;
  sources: string;
  contentStatus: 'draft' | 'approved';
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
  spread: '',
  pros: '',
  cons: '',
  biodiversity: '',
  sources: '',
  contentStatus: 'approved',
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
  spread: s.spread ?? '',
  pros: (s.pros ?? []).join('\n'),
  cons: (s.cons ?? []).join('\n'),
  biodiversity: s.biodiversity ?? '',
  sources: (s.sources ?? []).join('\n'),
  contentStatus: s.contentStatus ?? 'approved',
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
  spread: d.spread.trim(),
  pros: toLines(d.pros),
  cons: toLines(d.cons),
  biodiversity: d.biodiversity.trim(),
  sources: toLines(d.sources),
  contentStatus: d.contentStatus,
  replacements: d.replacements,
  active: d.active,
});

const PER_PAGE = 5;

export function SpeciesPanel({ onChanged }: { onChanged: () => void }) {
  const [county, setCountyId] = useState('lake-il');
  const { data, error, reload } = useLoad(() => adminApi.species(county), [county]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: 'error' | 'ok' }>({ text: '', tone: 'ok' });

  function done(text: string) {
    setDraft(null);
    setMsg({ text, tone: 'ok' });
    reload();
    onChanged();
  }

  if (draft) {
    return <SpeciesForm draft={draft} county={county} onCancel={() => setDraft(null)} onSaved={done} />;
  }

  const species = data?.species ?? [];
  const activeCount = species.filter((s) => s.active).length;
  const groups = chunk(species, PER_PAGE);

  const head = (
    <div key="head" className={SCREEN}>
      <Banner text={error} />
      <Banner text={msg.text} tone={msg.tone} />
      <label className="block">
        <span className="label">County list</span>
        <select className="field mt-1 w-full" value={county} onChange={(e) => setCountyId(e.target.value)}>
          {(data?.counties ?? [{ id: 'lake-il', name: 'Lake County', state: 'IL' }]).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}, {c.state}
            </option>
          ))}
        </select>
      </label>
      <div className="card border-l-4 border-l-moss p-3">
        <p className="label">{data?.counties.find((c) => c.id === county)?.name ?? 'County'} invasive list</p>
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

function SpeciesForm({ draft: initial, county, onCancel, onSaved }: { draft: Draft; county: string; onCancel: () => void; onSaved: (msg: string) => void }) {
  const [d, setD] = useState<Draft>(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const text = (k: 'scientificName' | 'commonName' | 'family') => (
    <input className="field" value={d[k]} onChange={(e) => set(k, e.target.value)} maxLength={120} />
  );
  const area = (k: 'synonyms' | 'habitat' | 'origin' | 'introduced' | 'identification' | 'bestTiming' | 'impact' | 'eradication' | 'disposal' | 'safety' | 'spread' | 'pros' | 'cons' | 'biodiversity' | 'sources', rows = 3) => (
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
      else await adminApi.addSpecies(county, input);
      onSaved(`${input.commonName} ${d.id ? 'updated' : 'added'}.`);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const [ai, setAi] = useState<{ busy: boolean; note: string; spend: LlmSpend | null }>({ busy: false, note: '', spend: null });
  useLoad(() => adminApi.llm().then((spend) => setAi((a) => ({ ...a, spend }))), []);

  async function draftWithAi(regenerate: boolean) {
    if (!/^\S+ \S+/.test(d.scientificName.trim())) {
      setError('Enter the scientific name (Genus species) on the first screen, then draft.');
      return;
    }
    setError('');
    setAi((a) => ({ ...a, busy: true, note: '' }));
    try {
      const r = await adminApi.draftSpecies({ scientificName: d.scientificName.trim(), commonName: d.commonName.trim(), county, regenerate });
      const j = (v: string[] | undefined) => (v ?? []).join('\n');
      setD((p) => ({
        ...p,
        family: r.draft.family || p.family,
        habitat: r.draft.habitat ?? p.habitat,
        origin: r.draft.origin ?? p.origin,
        introduced: r.draft.introduced ?? p.introduced,
        identification: r.draft.identification ?? p.identification,
        bestTiming: r.draft.bestTiming ?? p.bestTiming,
        spread: r.draft.spread ?? p.spread,
        impact: j(r.draft.impact),
        pros: j(r.draft.pros),
        cons: j(r.draft.cons),
        eradication: j(r.draft.eradication),
        disposal: r.draft.disposal ?? p.disposal,
        biodiversity: r.draft.biodiversity ?? p.biodiversity,
        contentStatus: 'draft',
      }));
      setAi({ busy: false, spend: r.spend, note: `${r.cached ? 'Saved draft reused' : 'Draft written'}. Check each screen.` });
    } catch (e) {
      setAi((a) => ({ ...a, busy: false }));
      setError(errMsg(e));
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

  const natives = Object.values(useRegistry().natives).sort((a, b) => a.commonName.localeCompare(b.commonName));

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
    <div key="ai" className={SCREEN}>
      <SectionHead title="AI first draft" />
      <p className="text-[15px] text-ink">
        Claude drafts the details from the name and marks the entry <b>Draft (hidden)</b>. Nothing is public until you review it and set <b>Approved</b>.
      </p>
      <button type="button" className="btn-primary w-full" disabled={ai.busy || ai.spend?.enabled === false} onClick={() => draftWithAi(Boolean(ai.note))}>
        {ai.busy ? 'Drafting…' : ai.note ? 'Write a new draft' : 'Draft details with AI'}
      </button>
      {ai.note && (
        <p className="text-[14px] text-moss" role="status">
          {ai.note} Tap the button again for a new draft.
        </p>
      )}
      <p className="mt-auto font-mono text-[12px] text-steel">
        {ai.spend
          ? ai.spend.enabled
            ? `${ai.spend.model} · $${ai.spend.usd.toFixed(3)} of $${ai.spend.cap} used in ${ai.spend.month}`
            : 'AI drafting is off: the server has no ANTHROPIC_API_KEY.'
          : ' '}
      </p>
    </div>,
    <div key="id" className={SCREEN}>
      <Field label="Other scientific names (one per line)">{area('synonyms', 2)}</Field>
      <Field label="How to identify it">{area('identification', 4)}</Field>
      <Field label="Habitat in this county">{area('habitat', 2)}</Field>
    </div>,
    <div key="origin" className={SCREEN}>
      <Field label="Native range">{area('origin', 2)}</Field>
      <Field label="How it was introduced">{area('introduced', 2)}</Field>
      <Field label="Ecological impact (one point per line)">{area('impact', 4)}</Field>
    </div>,
    <div key="spread" className={SCREEN}>
      <Field label="How it spreads">{area('spread', 3)}</Field>
      <Field label="Cons: harms to people, property, economy (one per line)">{area('cons', 4)}</Field>
      <Field label="Pros: why people planted it (one per line, optional)">{area('pros', 3)}</Field>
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
      <Field label="How replacing it with natives helps biodiversity">{area('biodiversity', 3)}</Field>
      <Field label="Sources (one per line)">{area('sources', 2)}</Field>
      <div className="grid grid-cols-2 border border-hair" role="radiogroup" aria-label="Content status">
        {(['approved', 'draft'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={d.contentStatus === v}
            onClick={() => set('contentStatus', v)}
            className={`min-h-[44px] border-r border-hair text-[15px] last:border-r-0 ${d.contentStatus === v ? 'bg-forest text-white' : 'bg-white text-ink'}`}
          >
            {v === 'approved' ? 'Approved (public)' : 'Draft (hidden)'}
          </button>
        ))}
      </div>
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
      <Pager pages={pages} titles={['Basics', 'Identify', 'Origin', 'Spread & cons', 'Removal', 'Disposal', 'Natives']} />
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

// ---------------------------------------------------------------------------
// Native plants
// ---------------------------------------------------------------------------
const EMPTY_NATIVE: NativeInput & { id: string | null } = { id: null, scientificName: '', commonName: '', form: 'Perennial', sun: '', soil: '', benefits: '', maintenance: '', active: true };

export function NativesPanel({ onChanged }: { onChanged: () => void }) {
  const { data, error, reload } = useLoad(adminApi.natives);
  const [draft, setDraft] = useState<(NativeInput & { id: string | null }) | null>(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setFormError('');
    try {
      const { id, ...input } = draft;
      await adminApi.saveNative(id, input);
      setDraft(null);
      reload();
      onChanged();
    } catch (e) {
      setFormError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!draft?.id) return;
    setBusy(true);
    try {
      await adminApi.deleteNative(draft.id);
      setDraft(null);
      reload();
      onChanged();
    } catch (e) {
      setFormError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (draft) {
    const set = <K extends keyof NativeInput>(k: K, v: NativeInput[K]) => setDraft((p) => (p ? { ...p, [k]: v } : p));
    return (
      <Pager
        titles={['Plant', 'Care']}
        pages={[
          <div key="a" className={SCREEN}>
            <Banner text={formError} />
            <Field label="Scientific name (Genus species)">
              <input className="field" value={draft.scientificName} onChange={(e) => set('scientificName', e.target.value)} disabled={!!draft.id} />
            </Field>
            <Field label="Common name">
              <input className="field" value={draft.commonName} onChange={(e) => set('commonName', e.target.value)} />
            </Field>
            <Field label="Type (Shrub, Perennial, Vine…)">
              <input className="field" value={draft.form} onChange={(e) => set('form', e.target.value)} />
            </Field>
            <Field label="Sun">
              <input className="field" value={draft.sun} onChange={(e) => set('sun', e.target.value)} />
            </Field>
            <Field label="Soil">
              <input className="field" value={draft.soil} onChange={(e) => set('soil', e.target.value)} />
            </Field>
          </div>,
          <div key="b" className={SCREEN}>
            <Field label="Why it is good for wildlife">
              <textarea className={AREA} rows={4} value={draft.benefits} onChange={(e) => set('benefits', e.target.value)} />
            </Field>
            <Field label="How to look after it (maintenance)">
              <textarea className={AREA} rows={4} value={draft.maintenance} onChange={(e) => set('maintenance', e.target.value)} />
            </Field>
            <div className="mt-auto grid gap-2">
              <button type="button" className="btn-primary w-full" onClick={save} disabled={busy}>
                {busy ? 'Saving…' : 'Save native plant'}
              </button>
              <button type="button" className="btn-outline w-full" onClick={() => setDraft(null)} disabled={busy}>
                Cancel
              </button>
              {draft.id && <ConfirmButton label="Remove plant" confirmLabel="Remove" onConfirm={remove} />}
            </div>
          </div>,
        ]}
      />
    );
  }

  const natives: ManagedNative[] = data?.natives ?? [];
  const groups = chunk(natives, 6);
  return (
    <Pager
      titles={['Overview', ...groups.map((_, i) => `Plants ${i + 1}`)]}
      pages={[
        <div key="h" className={SCREEN}>
          <Banner text={error} />
          <div className="card border-l-4 border-l-moss p-3">
            <p className="label">Native plants</p>
            <p className="mt-0.5 text-[15px] text-ink">
              <strong className="font-mono">{natives.length}</strong> native plants. Admins choose from these as replacements for each invasive species, and give care
              tips shown to users.
            </p>
          </div>
          <button type="button" className="btn-primary w-full" onClick={() => setDraft({ ...EMPTY_NATIVE })}>
            + Add Native Plant
          </button>
        </div>,
        ...groups.map((g, gi) => (
          <div key={gi} className={SCREEN}>
            <ul className="card divide-y divide-hair">
              {g.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className="flex min-h-[56px] w-full items-center gap-3 px-3 py-2 text-left"
                    onClick={() => setDraft({ id: n.id, scientificName: n.scientificName, commonName: n.commonName, form: n.form, sun: n.sun, soil: n.soil, benefits: n.benefits, maintenance: n.maintenance ?? '', active: n.active })}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-ink">{n.commonName}</span>
                      <span className="block truncate font-mono text-[13px] italic text-steel">{n.scientificName}</span>
                    </span>
                    <span className="font-mono text-[15px] text-steel">→</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )),
      ]}
    />
  );
}

// ---------------------------------------------------------------------------
// Counties
// ---------------------------------------------------------------------------
export function CountiesPanel({ onChanged }: { onChanged: () => void }) {
  const { data, error, reload } = useLoad(adminApi.counties);
  const [name, setName] = useState('');
  const [state, setState] = useState('IL');
  const [msg, setMsg] = useState('');

  async function run(fn: () => Promise<unknown>) {
    setMsg('');
    try {
      await fn();
      reload();
      onChanged();
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  const counties: County[] = data?.counties ?? [];
  return (
    <div className={SCREEN}>
      <Banner text={error || msg} />
      <SectionHead title="Counties served" right={`${counties.length}`} />
      <ul className="card divide-y divide-hair">
        {counties.map((c) => (
          <li key={c.id} className="p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium text-ink">
                {c.name}, {c.state}
              </p>
              <span className={`border px-1.5 py-0.5 font-mono text-[11px] ${c.active ? 'border-moss text-moss' : 'border-hair text-steel'}`}>{c.active ? 'ACTIVE' : 'HIDDEN'}</span>
            </div>
            <p className="mt-0.5 font-mono text-[12px] text-steel">LIST: {c.listStatus === 'verified' ? 'VERIFIED' : 'STARTER (NEEDS REVIEW)'}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" className="btn-outline min-h-[40px] text-[13px]" onClick={() => run(() => adminApi.updateCounty(c.id, { active: !c.active }))}>
                {c.active ? 'Hide' : 'Show'}
              </button>
              <button
                type="button"
                className="btn-outline min-h-[40px] text-[13px]"
                onClick={() => run(() => adminApi.updateCounty(c.id, { listStatus: c.listStatus === 'verified' ? 'starter' : 'verified' }))}
              >
                Mark {c.listStatus === 'verified' ? 'starter' : 'verified'}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <form
        className="card mt-auto space-y-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void run(async () => {
            await adminApi.addCounty({ name: name.trim(), state, note: 'New county: add invasive species and review them before marking verified.' });
            setName('');
          });
        }}
      >
        <p className="label">Add a county</p>
        <div className="grid grid-cols-[1fr_72px] gap-2">
          <input className="field" placeholder="County name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <input className="field" value={state} onChange={(e) => setState(e.target.value.toUpperCase().slice(0, 2))} aria-label="State" />
        </div>
        <button type="submit" className="btn-primary w-full">
          Add county
        </button>
      </form>
    </div>
  );
}
