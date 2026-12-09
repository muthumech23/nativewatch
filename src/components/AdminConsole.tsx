import { useEffect, useState } from 'react';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';
import { adminApi, type AdminUser, type AuditEvent, type OutboxMessage } from '../services/adminApi';
import { SpeciesPanel, NativesPanel, CountiesPanel, CommunityScansPanel } from './AdminRegistry';
import { Banner, SectionHead } from './AdminParts';
import { SCREEN, fmt, useLoad } from '../lib/adminHelpers';

type Panel = 'species' | 'natives' | 'counties' | 'scans' | 'activity';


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

        <div className="mt-3 grid grid-cols-5 border border-hair bg-white" role="tablist">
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
        {panel === 'activity' && <ActivityPanel isOwner={isOwner} />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------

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
