import { isNative } from '../lib/native';
import { PoweredByPlantNet } from './PoweredByPlantNet';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import type { TabId } from '../types';
import { isAdmin, type AdminUser } from '../services/adminApi';
import { BRAND } from '../brand';

/** NativeWatch mark: a leaf inside a scan frame. */
export function BrandMark({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M2 7V2h5M17 2h5v5M22 17v5h-5M7 22H2v-5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M7 17c0-6 4-10 10-10 0 6-4 10-10 10z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.4" />
      <path d="M7 17l6-6" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

/** Viewfinder overlay: corner ticks, centre crosshair, mil ticks. */
export function Reticle({ active = false }: { active?: boolean }) {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 300 400" preserveAspectRatio="none" aria-hidden="true">
      <g stroke="white" strokeWidth="2" fill="none" opacity="0.92">
        <path d="M24 60V24h36M240 24h36v36M276 340v36h-36M60 376H24v-36" />
      </g>
      <g stroke="white" strokeWidth="1" opacity="0.55">
        {[...Array(9)].map((_, i) => (
          <line key={`t${i}`} x1={70 + i * 20} y1="24" x2={70 + i * 20} y2={i % 2 ? 28 : 32} />
        ))}
        {[...Array(13)].map((_, i) => (
          <line key={`l${i}`} x1="24" y1={80 + i * 20} x2={i % 2 ? 28 : 32} y2={80 + i * 20} />
        ))}
      </g>
      <g stroke={active ? '#B8D98A' : 'white'} strokeWidth="1.2" opacity="0.9">
        <path d="M150 182v-14M150 218v14M132 200h-14M168 200h14" />
        <rect x="146" y="196" width="8" height="8" fill="none" />
      </g>
    </svg>
  );
}

export function Footer({ onNavigate }: { onNavigate: (t: TabId) => void }) {
  return (
    <footer className="mt-10 border-t border-hair px-4 pb-6 pt-5 text-center">
      <div className="flex flex-col items-center gap-2 text-forest">
        <BrandMark size={18} />
        <span className="text-[15px] font-semibold">{BRAND.fullName}</span>
      </div>
      <p className="mt-1 text-[13px] text-steel">{BRAND.slogan}</p>
      <p className="mt-2 font-mono text-[12px] tracking-[0.14em] text-steel-light">
        SUPPORTING BIODIVERSITY · NOW SERVING {BRAND.region.toUpperCase()}
      </p>
      <p className="mt-2 text-[13px] text-steel">{BRAND.builtBy}</p>
      <nav aria-label="Legal" className="mt-2 flex items-center justify-center gap-4 text-[13px] text-forest underline underline-offset-2">
        <button type="button" onClick={() => onNavigate('terms')}>Terms of Use</button>
        <button type="button" onClick={() => onNavigate('privacy')}>Privacy Policy</button>
        <button type="button" onClick={() => onNavigate('about')}>About</button>
      </nav>
      <PoweredByPlantNet className="mt-2" />
    </footer>
  );
}

const ICON = (children: ReactElement) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    {children}
  </svg>
);

const TABS: { id: TabId; label: string; icon: ReactElement }[] = [
  {
    id: 'home',
    label: 'Home',
    icon: ICON(<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />),
  },
  {
    id: 'scanner',
    label: 'Scanner',
    icon: ICON(
      <>
        <path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5" />
        <circle cx="12" cy="12" r="3.5" />
      </>,
    ),
  },
  {
    id: 'guide',
    label: 'Guide',
    icon: ICON(
      <>
        <path d="M5 3h11l3 3v15H5z" />
        <path d="M8 9h8M8 13h8M8 17h5" />
      </>,
    ),
  },
  {
    id: 'log',
    label: 'Field Log',
    icon: ICON(
      <>
        <path d="M4 4h16v16H4z" />
        <path d="M4 9h16M9 9v11" />
      </>,
    ),
  },
];

/** Bottom tab bar. Sits at the end of the page column, so it sticks to the viewport bottom inside the frame. */
export function BottomNav({
  tab,
  onChange,
  logCount,
  signedIn,
}: {
  tab: TabId;
  onChange: (t: TabId) => void;
  logCount: number;
  /** Guests see a lock on members-only tabs. */
  signedIn: boolean;
}) {
  return (
    <nav aria-label="Main" className="sticky bottom-0 z-30 border-t border-hair bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-4">
        {TABS.map((t) => {
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChange(t.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 ${
                active ? 'text-forest' : 'text-steel-light'
              }`}
            >
              {active && <span className="absolute inset-x-6 top-0 h-[2px] bg-forest" />}
              {t.icon}
              <span className="font-mono text-[12px] uppercase tracking-[0.12em]">
                {t.label}
                {t.id === 'log' && signedIn && logCount > 0 && <span className="ml-1 text-rust">[{logCount}]</span>}
                {t.id === 'log' && !signedIn && (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="ml-1 inline -translate-y-px" aria-label="sign in required">
                    <rect x="5" y="11" width="14" height="10" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

interface MenuItem {
  id: TabId;
  label: string;
  note: string;
}

const PUBLIC_PAGES: MenuItem[] = [
  { id: 'home', label: 'Home', note: `Our mission in ${BRAND.region}` },
  { id: 'about', label: 'About Us', note: 'Who we are and how the data works' },
  { id: 'contact', label: 'Contact Us', note: 'Questions, corrections, partnerships' },
  { id: 'terms', label: 'Terms of Use', note: 'Rules for using the app safely' },
  { id: 'privacy', label: 'Privacy Policy', note: 'What we collect and why' },
];

/** Secondary pages, opened from the top bar menu. Admin and account items appear only for the right people. */
export function SiteMenu({
  tab,
  onNavigate,
  user,
  online,
  onSignIn,
}: {
  tab: TabId;
  onNavigate: (t: TabId) => void;
  user: AdminUser | null;
  online: boolean;
  onSignIn: () => void;
}) {
  const [open, setOpen] = useState(false);
  const go = (t: TabId) => {
    setOpen(false);
    onNavigate(t);
  };
  // Changing page any other way (the bottom tabs stay usable while the menu is open) closes the menu too.
  // oxlint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOpen(false), [tab]);
  // Escape closes the menu, like tapping the backdrop.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const pages: MenuItem[] = [
    ...PUBLIC_PAGES,
    ...(isAdmin(user) && !isNative() ? [{ id: 'admin' as const, label: 'Admin', note: 'Invasive list, scans, keys and activity' }] : []),
    ...(user ? [{ id: 'account' as const, label: 'Account', note: user.email }] : []),
  ];
  const itemClass = (active: boolean) =>
    `flex min-h-[56px] w-full flex-col items-start justify-center border-b border-hair px-4 py-2 text-left last:border-b-0 ${
      active ? 'bg-forest-50' : 'active:bg-alabaster'
    }`;

  return (
    <div className="relative">
      {/* Dims the page behind the open menu; tapping it closes the menu. (The top bar must not use a backdrop filter: that
          would confine this fixed layer to the bar.) The menu button and the menu sit above it. */}
      {open && <div className="fixed inset-0 z-30 bg-ink/40" aria-hidden="true" onClick={() => setOpen(false)} />}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="site-menu"
        className={`flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 text-forest ${open ? 'relative z-40' : ''}`}
      >
        <span className="font-mono text-[12px] uppercase tracking-[0.12em]">{open ? 'Close' : 'Menu'}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {open && (
        <nav
          id="site-menu"
          aria-label="Site pages"
          className="absolute right-0 top-full z-40 w-[min(calc(100vw-2rem),280px)] border border-hair bg-white shadow-sm"
        >
          {pages.map((m) => (
            <button key={m.id} type="button" onClick={() => go(m.id)} aria-current={m.id === tab ? 'page' : undefined} className={itemClass(m.id === tab)}>
              <span className="text-[15px] font-semibold text-ink">{m.label}</span>
              <span className="max-w-full truncate text-[13px] text-steel">{m.note}</span>
            </button>
          ))}
          {!user && online && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onSignIn();
              }}
              className={itemClass(false)}
            >
              <span className="text-[15px] font-semibold text-ink">Sign In</span>
              <span className="text-[13px] text-steel">Save scans, keep a Field Log, report invasives</span>
            </button>
          )}
        </nav>
      )}
    </div>
  );
}

export function TopBar({
  title,
  right,
  tab,
  onNavigate,
  user,
  online,
  onSignIn,
}: {
  title: string;
  right?: ReactNode;
  tab: TabId;
  onNavigate: (t: TabId) => void;
  user: AdminUser | null;
  online: boolean;
  onSignIn: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 flex min-h-[52px] items-center justify-between gap-2 border-b border-hair bg-alabaster/95 pl-4 pr-2">
      <button type="button" onClick={() => onNavigate('home')} className="flex min-h-[44px] min-w-0 items-center gap-2 text-forest" aria-label={`${BRAND.appName} home`}>
        <BrandMark size={20} className="shrink-0" />
        <span className="truncate text-[15px] font-semibold tracking-tight">{BRAND.appName}</span>
        {tab !== 'home' && <span className="hidden truncate font-mono text-[12px] tracking-[0.14em] text-steel min-[380px]:inline">// {title}</span>}
      </button>
      <div className="flex shrink-0 items-center gap-2">
        {right}
        {!user && online && tab !== 'signin' && (
          <button type="button" onClick={onSignIn} className="min-h-[44px] px-1 font-mono text-[12px] uppercase tracking-[0.12em] text-forest underline underline-offset-4">
            Sign in
          </button>
        )}
        <SiteMenu tab={tab} onNavigate={onNavigate} user={user} online={online} onSignIn={onSignIn} />
      </div>
    </header>
  );
}
