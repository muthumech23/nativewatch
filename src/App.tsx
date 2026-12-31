import { useCallback, useEffect, useState } from 'react';
import type { EddmapsReceipt, GeoPoint, ScanRecord, TabId } from './types';
import { BottomNav, Footer, TopBar } from './components/Brand';
import { PlantBackdrop } from './components/PlantBackdrop';
import { HomePage } from './components/HomePage';
import { AboutPage } from './components/AboutPage';
import { LegalPage } from './components/LegalPage';
import { ContactPage } from './components/ContactPage';
import { ScannerView } from './components/ScannerView';
import { DiagnosticReport } from './components/DiagnosticReport';
import { EddmapsSheet } from './components/EddmapsSheet';
import { FieldLog } from './components/FieldLog';
import { GuideView } from './components/GuideView';
import { OnboardingModal } from './components/WorkflowGuide';
import { AuthGate, TermsPrompt } from './components/AuthGate';
import { supabase } from './lib/supabase';
import { BRAND } from './brand';
import { LockedFeature } from './components/LockedFeature';
import { AccountPage } from './components/AccountPage';
import { AdminConsole } from './components/AdminConsole';
import { adminApi, isAdmin, serverAvailable, type AdminUser } from './services/adminApi';
import { getCountyId, setRegistry, useRegistry } from './data/lakeCountyDatabase';
import { DEFAULT_LOCATION, requestGps, type GpsStatus } from './lib/geo';
import { storage } from './lib/storage';
import { isNative, listenForAuthLinks } from './lib/native';

const TITLES: Record<TabId, string> = {
  home: 'HOME',
  scanner: 'SCANNER',
  guide: 'GUIDE',
  log: 'FIELD LOG',
  about: 'ABOUT US',
  contact: 'CONTACT US',
  account: 'ACCOUNT',
  admin: 'ADMIN',
  signin: 'SIGN IN',
  terms: 'TERMS OF USE',
  privacy: 'PRIVACY',
};

/** Pages that need a signed-in account. Everything else, including the scanner, is open to everyone. */
const MEMBER_TABS: TabId[] = ['log', 'account'];

/** Load the admin-managed invasive list; the bundled copy stays in use if the server can't be reached. */
async function refreshRegistry() {
  if (!(await serverAvailable())) return;
  const r = await adminApi.registry(getCountyId()).catch(() => null);
  if (r) setRegistry({ invasives: r.invasives, natives: r.natives, counties: r.counties, revision: r.revision });
}

export default function App() {
  // The app always opens on Home. A setup link opens the sign-in page so the person can set a password.
  const { countyId } = useRegistry();
  useEffect(() => {
    void refreshRegistry(); // load the chosen county's list now and whenever it changes
  }, [countyId]);
  const [tab, setTab] = useState<TabId>('home');
  // Where to go after signing in (the page that asked for it).
  const [afterSignIn, setAfterSignIn] = useState<TabId>('home');
  const [location, setLocation] = useState<GeoPoint>(DEFAULT_LOCATION);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [currentScan, setCurrentScan] = useState<ScanRecord | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [receipts, setReceipts] = useState<EddmapsReceipt[]>(() => storage.loadReceipts());
  const [scans, setScans] = useState<ScanRecord[]>(() => storage.loadScans());
  const [onboarding, setOnboarding] = useState(false);

  const [session, setSession] = useState<{ checked: boolean; online: boolean; user: AdminUser | null; needsTerms: boolean }>({
    checked: false,
    online: false,
    user: null,
    needsTerms: false,
  });
  // True while the person opened a password-reset link and still has to choose a new password.
  const [recovery, setRecovery] = useState(false);

  // Who is signed in: read from our server whenever Supabase says the session changed (sign-in, sign-out, a link, a redirect back).
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const online = await serverAvailable();
      let me: { user: AdminUser | null; needsTerms?: boolean } = { user: null };
      if (online) me = await adminApi.me().catch(() => ({ user: null }));
      if (me.user && me.needsTerms && localStorage.getItem('nw.pendingTerms')) {
        // They ticked the box on the sign-in page before using Google or Apple.
        await adminApi.acceptTerms(localStorage.getItem('nw.pendingTerms') || BRAND.legalVersion).catch(() => undefined);
        localStorage.removeItem('nw.pendingTerms');
        me = { user: me.user, needsTerms: false };
      }
      if (alive) setSession({ checked: true, online, user: me.user, needsTerms: !!me.user && !!me.needsTerms });
    };
    void refresh();
    const sub = supabase?.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecovery(true);
        setTab('signin');
      }
      if (event !== 'TOKEN_REFRESHED') setTimeout(() => void refresh(), 0);
    });
    const stopLinks = listenForAuthLinks((m) => window.alert(m)); // after the subscription above, so it hears the result
    return () => {
      alive = false;
      stopLinks();
      sub?.data.subscription.unsubscribe();
    };
  }, []);

  const signedIn = !!session.user;
  const admin = isAdmin(session.user) && !isNative(); // admin tools live in the web app only
  // Admin needs an admin account; Sign In makes no sense once signed in, except to choose a new password after a reset link.
  const activeTab: TabId = (tab === 'admin' && !admin) || (tab === 'signin' && signedIn && !recovery) ? 'home' : tab;
  const locked = session.checked && !signedIn && MEMBER_TABS.includes(activeTab);

  const locate = useCallback(async () => {
    setGpsStatus('locating');
    try {
      const p = await requestGps();
      setLocation(p);
      setGpsStatus('locked');
    } catch (e) {
      setGpsStatus(e instanceof Error && e.message === 'denied' ? 'denied' : 'unavailable');
    }
  }, []);

  useEffect(() => {
    locate();
  }, [locate]);

  const changeTab = (t: TabId) => {
    setTab(t);
    // First visit: show the field briefing when the user reaches the scanner.
    if (t === 'scanner' && !storage.isOnboarded()) setOnboarding(true);
    window.scrollTo({ top: 0 });
  };

  /** Open the sign-in page, then come back to `returnTo` once signed in. */
  function askSignIn(returnTo: TabId = activeTab) {
    setAfterSignIn(returnTo === 'signin' ? 'home' : returnTo);
    changeTab('signin');
  }

  function handleSignedIn(u: AdminUser) {
    setRecovery(false);
    setSession((s) => ({ ...s, user: u }));
    changeTab(afterSignIn);
  }

  async function signOut() {
    await adminApi.logout().catch(() => undefined);
    setSession((s) => ({ ...s, user: null }));
    setTab('home');
  }

  function handleScanComplete(scan: ScanRecord) {
    setCurrentScan(scan);
    setScans((prev) => {
      const next = [scan, ...prev].slice(0, 25);
      storage.saveScans(next);
      return next;
    });
    window.scrollTo({ top: 0 });
  }

  function handleReceipt(r: EddmapsReceipt) {
    setReceipts((prev) => {
      const next = [r, ...prev];
      storage.saveReceipts(next);
      return next;
    });
  }

  function handleFiled(id: string) {
    setReceipts((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, filedAt: new Date().toISOString() } : r));
      storage.saveReceipts(next);
      return next;
    });
  }

  function closeOnboarding() {
    storage.setOnboarded();
    setOnboarding(false);
  }

  const reported = !!currentScan && receipts.some((r) => r.scanId === currentScan.id);

  const gpsBadge = (
    <span
      className={`font-mono text-[12px] tracking-wider ${
        location.source === 'gps' ? 'text-moss' : gpsStatus === 'locating' ? 'text-steel animate-blink' : 'text-steel-light'
      }`}
    >
      {gpsStatus === 'locating' ? 'GPS …' : location.source === 'gps' ? '● GPS' : '○ MANUAL'}
    </span>
  );

  return (
    // Outer gutter + framed page column: the hairline frame is the edge of the page.
    // Phones: a fixed screen with no page scroll; long views are split into Pager pages instead.
    <div className="h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-hidden bg-[#E3EAD3] p-2 sm:h-auto sm:min-h-screen sm:overflow-visible sm:p-3">
      <div className="isolate relative mx-auto flex h-full min-h-0 max-w-6xl flex-col border border-hair bg-alabaster sm:h-auto sm:min-h-[calc(100dvh-1.5rem)]">
        <PlantBackdrop />

        <TopBar
          title={TITLES[activeTab]}
          right={activeTab === 'scanner' ? gpsBadge : undefined}
          tab={activeTab}
          onNavigate={changeTab}
          user={session.user}
          online={session.online}
          onSignIn={() => askSignIn()}
        />

        <main className="flex min-h-0 flex-1 flex-col">
          {!session.checked && MEMBER_TABS.includes(activeTab) && (
            <p className="px-4 py-6 font-mono text-[13px] text-steel">CONNECTING…</p>
          )}

          {activeTab === 'home' && (
            <HomePage onNavigate={changeTab} user={session.user} online={session.online} onSignIn={() => askSignIn('scanner')} />
          )}

          {activeTab === 'signin' && (
            <AuthGate
              online={session.online}
              recovery={recovery}
              onSignedIn={handleSignedIn}
              onNavigate={changeTab}
              onCancel={() => {
                setRecovery(false);
                changeTab(afterSignIn);
              }}
            />
          )}

          {activeTab === 'scanner' &&
            (currentScan ? (
              <DiagnosticReport
                scan={currentScan}
                reported={reported}
                signedIn={signedIn}
                onSignIn={() => askSignIn('scanner')}
                onReport={() => setSheetOpen(true)}
                onNewScan={() => {
                  setCurrentScan(null);
                  window.scrollTo({ top: 0 });
                }}
              />
            ) : (
              <ScannerView
                location={location}
                gpsStatus={gpsStatus}
                signedIn={signedIn}
                onSignIn={() => askSignIn('scanner')}
                onLocate={locate}
                onSelectLocation={(p) => {
                  setLocation(p);
                  setGpsStatus((s) => (s === 'locating' ? 'idle' : s));
                }}
                onComplete={handleScanComplete}
              />
            ))}

          {activeTab === 'guide' && <GuideView onStartScanning={() => changeTab('scanner')} onOpenAdmin={() => changeTab('admin')} isAdmin={admin} />}

          {locked && activeTab === 'log' && (
            <LockedFeature
              title="Your Field Log"
              online={session.online}
              onSignIn={() => askSignIn('log')}
              onBack={() => changeTab('home')}
              benefits={[
                'Save every scan to your account, checked against your county’s invasive list.',
                'Keep a log of your sightings and export it for EDDMapS.',
                'Report invasive plants you find with high confidence.',
              ]}
            />
          )}
          {activeTab === 'log' && signedIn && session.user && (
            <FieldLog
              receipts={receipts}
              scans={scans}
              onGoScan={() => changeTab('scanner')}
              onOpenScan={(s) => {
                setCurrentScan(s);
                changeTab('scanner');
              }}
              onClear={() => {
                setReceipts([]);
                setScans([]);
                storage.saveReceipts([]);
                storage.saveScans([]);
              }}
            />
          )}

          {activeTab === 'about' && <AboutPage onNavigate={changeTab} />}
          {activeTab === 'contact' && <ContactPage />}
          {(activeTab === 'terms' || activeTab === 'privacy') && <LegalPage doc={activeTab} onNavigate={changeTab} />}
          {activeTab === 'account' && session.user && <AccountPage user={session.user} onSignOut={signOut} />}
          {locked && activeTab === 'account' && (
            <LockedFeature
              title="Your Account"
              online={session.online}
              onSignIn={() => askSignIn('account')}
              onBack={() => changeTab('home')}
              benefits={['Manage your name, email and password.']}
            />
          )}
          {activeTab === 'admin' && session.user && admin && (
            <AdminConsole user={session.user} onSignOut={signOut} onRegistryChanged={refreshRegistry} />
          )}
        </main>

        <div className="hidden sm:block">
          <Footer onNavigate={changeTab} />
        </div>
        <BottomNav tab={activeTab} onChange={changeTab} logCount={receipts.length} signedIn={signedIn} />

        {sheetOpen && currentScan && signedIn && (
          <EddmapsSheet
            scan={currentScan}
            onClose={() => setSheetOpen(false)}
            onSubmit={handleReceipt}
            onFiled={handleFiled}
            onViewLog={() => {
              setSheetOpen(false);
              changeTab('log');
            }}
          />
        )}
        {onboarding && <OnboardingModal onClose={closeOnboarding} />}
        {session.needsTerms && (
          <TermsPrompt
            onAccept={async () => {
              await adminApi.acceptTerms(BRAND.legalVersion);
              setSession((x) => ({ ...x, needsTerms: false }));
            }}
            onDecline={signOut}
            onNavigate={changeTab}
          />
        )}
      </div>
    </div>
  );
}
