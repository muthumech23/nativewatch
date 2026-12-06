import { useEffect, useState, type FormEvent } from 'react';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';
import { adminApi, type AdminUser, type AuditEvent, type ManagedKey, type OutboxMessage } from '../services/adminApi';
import { SpeciesPanel, NativesPanel, CountiesPanel, CommunityScansPanel } from './AdminRegistry';
import { Banner, ConfirmButton, SectionHead } from './AdminParts';
import { SCREEN, errMsg, fmt, useLoad } from '../lib/adminHelpers';

type Panel = 'species' | 'natives' | 'counties' | 'scans' | 'keys' | 'activity';


/** Shown only to owner and admin accounts. Access is set by OWNER_EMAIL and ADMIN_EMAILS in the server's .env. */
export function AdminConsole({
  user,
  onSignOut,
  onRegistryChanged,
}: {
  user: AdminUser;
  onSignOut: () => void;
  /** Called after an admin edits the invasive list, so the rest of the app picks up the change. */
  onRegistryChanged: () => void;
}) {
  const isOwner = user.role === 'owner';
  const panels: { id: Panel; label: string }[] = [
    { id: 'species', label: 'Plants' },
    { id: 'natives', label: 'Native' },
    { id: 'counties', label: 'County' },
    { id: 'scans', label: 'Scans' },
    { id: 'keys', label: 'Keys' },
    { id: 'activity', label: 'Log' },
  ];
  const [panel, setPanel] = useState<Panel>('species');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-4 pt-3">
        <div className="card flex items-start justify-between gap-3 p-3">
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{user.name}</p>
            <p className="truncate font-mono text-[13px] text-steel">{user.email}</p>
            <span className={`mt-1.5 inline-block px-1.5 py-0.5 font-mono text-[12px] font-bold tracking-wider text-white ${isOwner ? 'bg-forest' : 'bg-steel'}`}>
              {isOwner ? 'OWNER' : 'ADMIN'}
            </span>
          </div>
          <button type="button" className="btn-outline shrink-0 px-3 font-mono text-[13px]" onClick={onSignOut}>
            SIGN OUT
          </button>
        </div>

        <div className="mt-3 grid grid-cols-6 border border-hair bg-white" role="tablist">
          {panels.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={panel === p.id}
              onClick={() => setPanel(p.id)}
              className={`min-h-[44px] border-r border-hair font-mono text-[12px] tracking-normal last:border-r-0 ${
                panel === p.id ? 'bg-forest text-white' : 'text-steel'
              }`}
            >
              {p.label.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {panel === 'species' && <SpeciesPanel onChanged={onRegistryChanged} />}
        {panel === 'natives' && <NativesPanel onChanged={onRegistryChanged} />}
        {panel === 'counties' && <CountiesPanel onChanged={onRegistryChanged} />}
        {panel === 'scans' && <CommunityScansPanel />}
        {panel === 'keys' && <KeysPanel />}
        {panel === 'activity' && <ActivityPanel isOwner={isOwner} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

function KeysPanel() {
  const { data, error, reload } = useLoad(adminApi.keys);
  const usage = useLoad(adminApi.usage).data;
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [reveal, setReveal] = useState(false);
  const [activate, setActivate] = useState(true);
  const [msg, setMsg] = useState<{ text: string; tone: 'error' | 'ok' }>({ text: '', tone: 'ok' });
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  async function act(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn();
      setMsg({ text: ok, tone: 'ok' });
      reload();
    } catch (e) {
      setMsg({ text: errMsg(e), tone: 'error' });
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!label.trim() || value.trim().length < 8) {
      setMsg({ text: 'Enter a label and the full API key.', tone: 'error' });
      return;
    }
    setBusy(true);
    await act(() => adminApi.addKey({ label: label.trim(), value: value.trim(), activate }), activate ? 'Key saved and activated.' : 'Key saved.');
    setBusy(false);
    setLabel('');
    setValue('');
    setReveal(false);
    setAdding(false);
  }

  const active = data?.keys.find((k) => k.active);

  return (
    <Pager
      pages={[
        <div key="head" className={SCREEN}>
          <Banner text={error} />
          <Banner text={msg.text} tone={msg.tone} />

          <div className={`card border-l-4 p-3 ${active || data?.envFallback ? 'border-l-moss' : 'border-l-rust'}`}>
            <p className="label">Scanner is using</p>
            {active ? (
              <p className="mt-0.5 text-[15px] text-ink">
                <strong>{active.label}</strong> <span className="font-mono text-[13px] text-steel">{active.masked}</span>
              </p>
            ) : data?.envFallback ? (
              <p className="mt-0.5 text-[15px] text-ink">Server environment key (PLANTNET_API_KEY)</p>
            ) : (
              <p className="mt-0.5 text-[15px] text-rust">No active key — scans run in offline demo mode.</p>
            )}
            {usage && (
              <p className={`mt-1 font-mono text-[13px] ${usage.total >= usage.appPerDay * 0.8 ? 'text-rust' : 'text-steel'}`}>
                TODAY {usage.total}/{usage.appPerDay} · GUESTS {usage.guest}/{usage.guestShare}
                {usage.total >= usage.appPerDay * 0.8 ? ' · NEARING LIMIT' : ''}
              </p>
            )}
          </div>

          <div>
            <SectionHead title="Pl@ntNet Keys" right={`${data?.keys.length ?? 0} STORED`} />
            {adding ? (
              <form onSubmit={add} className="card space-y-3 p-3" noValidate>
                <label className="block">
                  <span className="label">Label</span>
                  <input className="field mt-1" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Spring 2027 field season" maxLength={80} />
                </label>
                <label className="block">
                  <span className="label">API key</span>
                  <input
                    className="field mt-1 font-mono"
                    type={reveal ? 'text' : 'password'}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Paste from my.plantnet.org"
                  />
                </label>
                <button type="button" className="min-h-[44px] font-mono text-[13px] text-steel underline" onClick={() => setReveal((v) => !v)}>
                  {reveal ? 'HIDE KEY' : 'SHOW KEY'}
                </button>
                <div>
                  <span className="label">Make it the active key now?</span>
                  <div className="mt-1 grid grid-cols-2 border border-hair" role="radiogroup">
                    {[true, false].map((v) => (
                      <button
                        key={String(v)}
                        type="button"
                        role="radio"
                        aria-checked={activate === v}
                        onClick={() => setActivate(v)}
                        className={`min-h-[44px] border-r border-hair text-[15px] last:border-r-0 ${activate === v ? 'bg-forest text-white' : 'bg-white text-ink'}`}
                      >
                        {v ? 'Yes, activate' : 'Save inactive'}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[13px] leading-snug text-steel">Keys are encrypted on the server. After saving, only the last 4 characters are ever shown.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="btn-outline" onClick={() => setAdding(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary" disabled={busy}>
                    {busy ? 'Saving…' : 'Save Key'}
                  </button>
                </div>
              </form>
            ) : (
              <button type="button" className="btn-primary w-full" onClick={() => setAdding(true)}>
                + Add API Key
              </button>
            )}
          </div>
        </div>,
        ...chunk(data?.keys ?? [], 2).map((group, gi) => (
          <div key={`keys-${gi}`} className={SCREEN}>
            <ul className="space-y-2">
              {group.map((k: ManagedKey) => (
                <li key={k.id} className={`card p-3 ${k.active ? 'border-moss' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{k.label}</p>
                      <p className="font-mono text-[13px] text-steel">{k.masked}</p>
                    </div>
                    <span
                      className={`shrink-0 border px-1.5 py-0.5 font-mono text-[13px] font-bold tracking-wider ${
                        k.active ? 'border-moss bg-moss text-white' : 'border-hair text-steel'
                      }`}
                    >
                      {k.active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                  <dl className="mt-2 space-y-0.5 font-mono text-[12px] text-steel">
                    <div>ADDED {fmt(k.createdAt).toUpperCase()}{k.createdBy ? ` · ${k.createdBy}` : ''}</div>
                    <div>
                      USED {k.useCount}× · LAST {fmt(k.lastUsedAt).toUpperCase()}
                    </div>
                  </dl>
                  <div className="mt-3 flex gap-2">
                    {k.active ? (
                      <button type="button" className="btn-outline flex-1 text-[13px]" onClick={() => act(() => adminApi.deactivateKey(k.id), 'Key deactivated.')}>
                        Deactivate
                      </button>
                    ) : (
                      <button type="button" className="btn-primary flex-1 text-[13px]" onClick={() => act(() => adminApi.activateKey(k.id), 'Key activated.')}>
                        Activate
                      </button>
                    )}
                    <ConfirmButton label="Delete" confirmLabel="Delete" onConfirm={() => act(() => adminApi.deleteKey(k.id), 'Key deleted.')} />
                  </div>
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

const ACTION_LABEL: Record<string, string> = {
  'key.added': 'Added key',
  'key.activated': 'Activated key',
  'key.deactivated': 'Deactivated key',
  'key.deleted': 'Deleted key',
  'species.added': 'Added invasive species',
  'species.updated': 'Edited invasive species',
  'species.deleted': 'Removed invasive species',
  'account.created': 'Account created',
  'auth.login': 'Signed in',
  'auth.password_set': 'Set password',
  'auth.password_changed': 'Changed password',
  'contact.received': 'Contact message received',
  'owner.created': 'Owner account created',
  'owner.email_changed': 'Owner email changed',
  'owner.name_changed': 'Owner name changed',
  'owner.password_from_env': 'Owner password set from env',
};

function ActivityPanel({ isOwner }: { isOwner: boolean }) {
  const { data, error } = useLoad(adminApi.audit);
  const [outbox, setOutbox] = useState<{ messages: OutboxMessage[]; emailConfigured: boolean } | null>(null);
  const [showOutbox, setShowOutbox] = useState(false);

  useEffect(() => {
    if (isOwner && showOutbox && !outbox) adminApi.outbox().then(setOutbox).catch(() => undefined);
  }, [isOwner, showOutbox, outbox]);

  return (
    <Pager
      pages={[
        <div key="head" className={SCREEN}>
          <Banner text={error} />
          <SectionHead title={isOwner ? 'Activity Log' : 'Admin Activity'} right="LAST 100" />
          {data && data.events.length === 0 && <p className="card p-4 text-[15px] text-steel">No activity yet.</p>}
        </div>,
        ...chunk(data?.events ?? [], 8).map((group, gi) => (
          <div key={`events-${gi}`} className={SCREEN}>
            <ul className="card divide-y divide-hair">
              {group.map((ev: AuditEvent, i) => (
                <li key={i} className="px-3 py-2.5">
                  <p className="text-[15px] text-ink">
                    <strong className="font-medium">{ACTION_LABEL[ev.action] ?? ev.action}</strong>
                    {ev.detail && <span className="text-steel"> — {ev.detail}</span>}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[12px] text-steel-light">
                    {fmt(ev.at).toUpperCase()} · {ev.actor}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )),
        ...(isOwner
          ? [
              <div key="email-toggle" className={SCREEN}>
                <button
                  type="button"
                  onClick={() => setShowOutbox((v) => !v)}
                  className="flex min-h-[48px] w-full items-center justify-between border-b border-ink font-mono text-[13px] tracking-wider text-forest"
                  aria-expanded={showOutbox}
                >
                  <span>EMAIL LOG</span>
                  <span>{showOutbox ? '−' : '+'}</span>
                </button>
                <p className="text-[13px] leading-snug text-steel">Emails the server has sent, or tried to send, newest first.</p>
              </div>,
              ...(showOutbox && outbox
                ? outbox.messages.length === 0
                  ? [
                      <div key="no-mail" className={SCREEN}>
                        <p className="card p-3 text-[15px] text-steel">No emails sent yet.</p>
                      </div>,
                    ]
                  : chunk(outbox.messages, 3).map((group, gi) => (
                      <div key={`mail-${gi}`} className={SCREEN}>
                        <ul className="card divide-y divide-hair">
                          {group.map((m) => (
                            <li key={m.id} className="px-3 py-2.5">
                              <p className="text-[15px] text-ink">{m.subject}</p>
                              <p className="mt-0.5 break-all font-mono text-[12px] text-steel">
                                TO {m.to} · {fmt(m.at).toUpperCase()}
                              </p>
                              <p className={`mt-0.5 font-mono text-[12px] ${m.delivered ? 'text-moss' : 'text-rust'}`}>
                                {m.delivered ? 'DELIVERED' : m.error ?? 'NOT DELIVERED'}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                : []),
            ]
          : []),
      ]}
    />
  );
}
