import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { adminApi, type AdminUser } from '../services/adminApi';
import { BrandMark } from './Brand';
import { BRAND } from '../brand';
import type { TabId } from '../types';
import { enabledProviders } from '../lib/supabase';

type View = 'welcome' | 'signin' | 'create' | 'created' | 'setup';

const TITLES: Record<View, string> = {
  welcome: 'Sign In or Join',
  signin: 'Sign In',
  create: 'Create Account',
  created: 'Check Your Email',
  setup: 'Choose a New Password',
};

interface Props {
  /** False when this copy of the app cannot reach the server (for example a static preview). */
  online: boolean;
  /** True when the person opened a password-reset link and must choose a new password. */
  recovery: boolean;
  onSignedIn: (u: AdminUser) => void;
  /** Leave without signing in (back to the page that asked). */
  onCancel: () => void;
  onNavigate: (t: TabId) => void;
}

interface SignInOptions {
  google: boolean;
  apple: boolean;
  demoPin: boolean;
}

/** Sign in, create an account, or choose a new password from a reset link. Opened on request; never forced on visitors. */
export function AuthGate({ online, recovery, onSignedIn, onCancel, onNavigate }: Props) {
  const [view, setView] = useState<View>(recovery ? 'setup' : 'welcome');
  useEffect(() => {
    if (recovery) setView('setup');
  }, [recovery]);

  const [options, setOptions] = useState<SignInOptions | null>(null);
  useEffect(() => {
    if (!online) return;
    Promise.all([enabledProviders(), adminApi.config().catch(() => ({ demoPin: false }))]).then(([p, c]) => setOptions({ ...p, demoPin: c.demoPin }));
  }, [online]);

  return (
    <section aria-label={TITLES[view]} className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-[56px] items-center gap-2 border-b border-hair bg-white px-4 py-3">
        <BrandMark size={18} className="shrink-0 text-forest" />
        <div className="min-w-0">
          <p className="label">{BRAND.appName} // Account</p>
          <p className="truncate text-[15px] font-semibold text-forest">{TITLES[view]}</p>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 pt-4">
        {view === 'welcome' && (
          <Welcome online={online} options={options} onSignIn={() => setView('signin')} onCreate={() => setView('create')} onCancel={onCancel} onDone={onSignedIn} onNavigate={onNavigate} />
        )}
        {view === 'signin' && <SignIn options={options} onDone={onSignedIn} onCreate={() => setView('create')} onBack={() => setView('welcome')} onNavigate={onNavigate} />}
        {view === 'create' && <CreateAccount options={options} onSignedIn={onSignedIn} onDone={() => setView('created')} onBack={() => setView('welcome')} onNavigate={onNavigate} />}
        {view === 'created' && (
          <Notice tone="moss" title="✓ CHECK YOUR EMAIL">
            We sent a link to confirm your address. Open it on this device, then sign in.
            <button type="button" className="btn-outline mt-3 w-full" onClick={() => setView('signin')}>
              Sign in instead
            </button>
          </Notice>
        )}
        {view === 'setup' && <Setup onDone={onSignedIn} onBack={onCancel} />}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

function Notice({ tone = 'steel', title, children }: { tone?: 'steel' | 'rust' | 'moss'; title: string; children: ReactNode }) {
  const border = tone === 'rust' ? 'border-l-rust' : tone === 'moss' ? 'border-l-moss' : 'border-l-steel';
  const color = tone === 'rust' ? 'text-rust' : tone === 'moss' ? 'text-moss' : 'text-steel';
  return (
    <div className={`card border-l-4 ${border} p-3 text-[15px] leading-snug text-ink`}>
      <p className={`font-mono text-[13px] font-bold tracking-wider ${color}`}>{title}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function ErrorList({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="border border-rust bg-rust-50 p-3 text-[15px] text-rust">
      {error}
    </p>
  ) : null;
}

const hasSocial = (o: SignInOptions | null) => !!o && (o.google || o.apple);

/** Google and Apple buttons (only for what the Supabase project has switched on), plus the sponsor-demo PIN when the server enables it. */
function SocialButtons({ cfg, demoAccess = false, onDone, onNavigate }: { cfg: SignInOptions | null; demoAccess?: boolean; onDone: (u: AdminUser) => void; onNavigate: (t: TabId) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [pin, setPin] = useState('');

  if (!cfg || (!cfg.google && !cfg.apple && !(demoAccess && cfg.demoPin))) return null;

  async function go(provider: 'google' | 'apple') {
    setBusy(true);
    setError('');
    try {
      // The notice under the buttons says continuing accepts the terms; we record it once they are signed in.
      localStorage.setItem('nw.pendingTerms', BRAND.legalVersion);
      const me = await adminApi.socialLogin(provider); // web: leaves for Google/Apple and comes back signed in
      if (me?.user) onDone(me.user);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (!/cancel/i.test(msg)) setError(msg || 'Sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  async function demo(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const me = await adminApi.demoLogin(pin);
      if (me.user) onDone(me.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect PIN.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {cfg.apple && (
        <button type="button" disabled={busy} onClick={() => go('apple')} className="btn w-full border-ink bg-ink text-white">
           Continue with Apple
        </button>
      )}
      {cfg.google && (
        <button type="button" disabled={busy} onClick={() => go('google')} className="btn-outline w-full">
          <span className="font-bold text-[#4285F4]">G</span> Continue with Google
        </button>
      )}
      {(cfg.apple || cfg.google) && (
        <p className="text-center text-[12px] leading-snug text-steel">
          I am 13 or older and accept the{' '}
          <button type="button" className="underline" onClick={() => onNavigate('terms')}>Terms of Use</button> and{' '}
          <button type="button" className="underline" onClick={() => onNavigate('privacy')}>Privacy Policy</button>.
        </p>
      )}
      {demoAccess &&
        cfg.demoPin &&
        (pinOpen ? (
          <form onSubmit={demo} className="card flex gap-2 p-2">
            <input className="field min-w-0 flex-1" type="password" inputMode="numeric" autoComplete="off" placeholder="Demo PIN" value={pin} onChange={(e) => setPin(e.target.value)} />
            <button type="submit" className="btn-primary px-3" disabled={busy || pin.length < 6}>
              Go
            </button>
          </form>
        ) : (
          <button type="button" className="min-h-[32px] w-full font-mono text-[12px] tracking-wider text-steel underline underline-offset-2" onClick={() => setPinOpen(true)}>
            SPONSOR DEMO ACCESS
          </button>
        ))}
      <ErrorList error={error} />
    </div>
  );
}

function Welcome({ online, options, onSignIn, onCreate, onCancel, onDone, onNavigate }: { online: boolean; options: SignInOptions | null; onSignIn: () => void; onCreate: () => void; onCancel: () => void; onDone: (u: AdminUser) => void; onNavigate: (t: TabId) => void }) {
  return (
    <>
      <div className="card p-3">
        <p className="text-[16px] font-semibold leading-snug text-forest">Join neighbors protecting native plants in {BRAND.region}.</p>
        <ul className="mt-1.5 space-y-0.5 text-[14px] leading-snug text-ink">
          {['Every scan saved to your account', 'Your own Field Log and exports', 'EDDMapS reports for invasive plants'].map((t) => (
            <li key={t} className="flex gap-2">
              <span className="text-moss">✓</span>
              {t}
            </li>
          ))}
        </ul>
        <p className={`mt-1.5 text-[12px] leading-snug text-steel ${hasSocial(options) ? '[@media(max-height:700px)]:hidden' : ''}`}>Scanning and the guide stay free without an account.</p>
      </div>

      {!online && (
        <Notice tone="rust" title="ACCOUNTS UNAVAILABLE">
          Can’t reach NativeWatch right now, so sign-in is unavailable. Check your connection and try again. You can still read the guide and the invasive list.
        </Notice>
      )}

      <div className="mt-auto space-y-2">
        {online && <SocialButtons cfg={options} demoAccess onDone={onDone} onNavigate={onNavigate} />}
        <button type="button" className="btn-primary w-full" onClick={onSignIn} disabled={!online}>
          Sign In
        </button>
        <button type="button" className="btn-outline w-full" onClick={onCreate} disabled={!online}>
          Create a Free Account
        </button>
        <button type="button" className="min-h-[40px] w-full font-mono text-[13px] tracking-wider text-steel underline underline-offset-2" onClick={onCancel}>
          NOT NOW
        </button>
      </div>
    </>
  );
}

function SignIn({ options, onDone, onCreate, onBack, onNavigate }: { options: SignInOptions | null; onDone: (u: AdminUser) => void; onCreate: () => void; onBack: () => void; onNavigate: (t: TabId) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { user } = await adminApi.login(email, password);
      if (user) onDone(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {hasSocial(options) && (
        <>
          <SocialButtons cfg={options} onDone={onDone} onNavigate={onNavigate} />
          <p className="label text-center">or use email</p>
        </>
      )}
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <label className="block">
          <span className="label">Email</span>
          <input className="field mt-1" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Password</span>
          <input className="field mt-1" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <ErrorList error={error} />
        <button type="submit" className="btn-primary w-full" disabled={busy || !email || !password}>
          {busy ? 'Signing in…' : 'Sign In'}
        </button>
      </form>
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={onBack} className="min-h-[44px] font-mono text-[13px] tracking-wider text-steel underline underline-offset-2">
          ← BACK
        </button>
        <ForgotPassword email={email} />
        <button type="button" onClick={onCreate} className="min-h-[44px] text-[13px] font-medium text-forest underline underline-offset-2">
          Create an account
        </button>
      </div>
    </div>
  );
}

function CreateAccount({ options, onSignedIn, onDone, onBack, onNavigate }: { options: SignInOptions | null; onSignedIn: (u: AdminUser) => void; onDone: () => void; onBack: () => void; onNavigate: (t: TabId) => void }) {
  const [name, setName] = useState('');
  const [useEmail, setUseEmail] = useState(false);
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter your name and a valid email address.');
      return;
    }
    if (password.length < 10) {
      setError('Use a password of at least 10 characters.');
      return;
    }
    if (!agreed) {
      setError('Please accept the Terms of Use and Privacy Policy to continue.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      // Recorded as soon as the person is signed in (now, or after they open the confirmation email).
      localStorage.setItem('nw.pendingTerms', BRAND.legalVersion);
      const r = await adminApi.signup(name.trim(), email.trim(), password);
      if (r.signedIn) {
        await adminApi.acceptTerms(BRAND.legalVersion);
        localStorage.removeItem('nw.pendingTerms');
        const me = await adminApi.me();
        if (me.user) return onSignedIn(me.user);
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  }

  // With Google or Apple on, offer them first and keep the email form on its own screen so both fit a phone.
  if (hasSocial(options) && !useEmail) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <SocialButtons cfg={options} onDone={onSignedIn} onNavigate={onNavigate} />
        <p className="label text-center">or</p>
        <button type="button" className="btn-primary w-full" onClick={() => setUseEmail(true)}>
          Sign up with email
        </button>
        <BackLink onBack={onBack} />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4" noValidate>
      <label className="block">
        <span className="label">Full name</span>
        <input className="field mt-1" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">Email</span>
        <input className="field mt-1" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">Password (10+ characters)</span>
        <input className="field mt-1" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="flex items-start gap-3 text-[15px] leading-snug text-ink">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-forest" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>
          I am 13 or older (under 18 with a parent’s permission) and accept the{' '}
          <button type="button" className="font-medium text-forest underline underline-offset-2" onClick={() => onNavigate('terms')}>
            Terms of Use
          </button>{' '}
          and{' '}
          <button type="button" className="font-medium text-forest underline underline-offset-2" onClick={() => onNavigate('privacy')}>
            Privacy Policy
          </button>
          .
        </span>
      </label>
      <ErrorList error={error} />
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {busy ? 'Creating…' : 'Create Account'}
      </button>
      <BackLink onBack={hasSocial(options) ? () => setUseEmail(false) : onBack} />
    </form>
  );
}

function Setup({ onDone, onBack }: { onDone: (u: AdminUser) => void; onBack: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 10) return setError('Use at least 10 characters.');
    if (password !== confirm) return setError('Passwords don’t match.');
    setBusy(true);
    setError('');
    try {
      const { user } = await adminApi.setPassword(password);
      if (user) onDone(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set the password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4" noValidate>
      <label className="block">
        <span className="label">New password (10+ characters)</span>
        <input className="field mt-1" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">Confirm password</span>
        <input className="field mt-1" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      <ErrorList error={error} />
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {busy ? 'Saving…' : 'Save Password & Sign In'}
      </button>
      <BackLink onBack={onBack} />
    </form>
  );
}

/** Shown over the app when someone signed in (for example with Google) but has not accepted the current terms yet. */
export function TermsPrompt({ onAccept, onDecline, onNavigate }: { onAccept: () => Promise<void>; onDecline: () => void; onNavigate: (t: TabId) => void }) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4" role="dialog" aria-modal="true" aria-label="Accept the terms">
      <div className="card w-full max-w-sm space-y-3 p-4">
        <p className="text-[17px] font-semibold text-forest">One last step</p>
        <label className="flex items-start gap-3 text-[15px] leading-snug text-ink">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-forest" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            I am 13 or older (under 18 with a parent’s permission) and accept the{' '}
            <button type="button" className="font-medium text-forest underline" onClick={() => onNavigate('terms')}>Terms of Use</button> and{' '}
            <button type="button" className="font-medium text-forest underline" onClick={() => onNavigate('privacy')}>Privacy Policy</button>.
          </span>
        </label>
        <button type="button" className="btn-primary w-full" disabled={!agreed || busy} onClick={async () => { setBusy(true); try { await onAccept(); } finally { setBusy(false); } }}>
          Continue
        </button>
        <button type="button" className="btn-outline w-full" onClick={onDecline}>Sign out</button>
      </div>
    </div>
  );
}

function BackLink({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" onClick={onBack} className="mt-auto min-h-[44px] font-mono text-[13px] tracking-wider text-steel underline underline-offset-2">
      ← BACK
    </button>
  );
}

function ForgotPassword({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  async function send() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setState('error');
    setState('busy');
    try {
      await adminApi.forgotPassword(email.trim());
      setState('sent');
    } catch {
      setState('error');
    }
  }
  if (state === 'sent') return <p className="text-center text-[14px] text-moss">If that email has an account, a reset link is on its way.</p>;
  return (
    <p className="text-center text-[13px] text-steel">
      <button type="button" onClick={send} disabled={state === 'busy'} className="min-h-[44px] font-medium text-forest underline underline-offset-2">
        {state === 'busy' ? 'Sending…' : 'Forgot password?'}
      </button>
      {state === 'error' && <span className="block text-rust">Enter your email above first.</span>}
    </p>
  );
}
