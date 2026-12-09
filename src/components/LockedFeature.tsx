import { BrandMark } from './Brand';

interface Props {
  title: string;
  /** What signing in unlocks here. */
  benefits: string[];
  online: boolean;
  onSignIn: () => void;
  onBack: () => void;
}

/** Shown in place of a members-only page when nobody is signed in. */
export function LockedFeature({ title, benefits, online, onSignIn, onBack }: Props) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-6 sm:pb-8">
      <div className="flex items-center gap-2 text-forest">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="5" y="11" width="14" height="10" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
        <p className="label">Members only</p>
      </div>
      <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-forest">{title}</h1>
      <div className="card p-4">
        <p className="text-[15px] font-medium text-ink">Sign in with a free account to:</p>
        <ul className="mt-2 space-y-2">
          {benefits.map((b) => (
            <li key={b} className="flex gap-2 text-[15px] leading-snug text-ink">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-forest" />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
      {!online && (
        <p className="border border-rust bg-rust-50 p-3 text-[15px] text-rust">
          Can’t reach NativeWatch right now, so sign-in is unavailable. Check your connection and try again.
        </p>
      )}
      <div className="mt-auto space-y-2">
        <button type="button" className="btn-primary w-full" onClick={onSignIn} disabled={!online}>
          Sign In or Create Account
        </button>
        <button type="button" className="btn-outline w-full" onClick={onBack}>
          Back to Home
        </button>
      </div>
      <p className="flex items-center justify-center gap-1.5 text-[13px] text-steel">
        <BrandMark size={13} className="text-forest" />
        Scanning and the plant guide stay open to everyone.
      </p>
    </div>
  );
}
