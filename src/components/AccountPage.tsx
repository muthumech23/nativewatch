import { useState, type FormEvent } from 'react';
import { adminApi, isAdmin, type AdminUser } from '../services/adminApi';
import { Pager } from './Pager';

const ROLE_LABEL: Record<AdminUser['role'], string> = { owner: 'OWNER', admin: 'ADMIN', member: 'MEMBER' };

/** One phone screen: fills the space under the top bar, no scrolling. */
const SCREEN = 'flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4';

export function AccountPage({ user, onSignOut }: { user: AdminUser; onSignOut: () => void }) {
  return (
    <Pager
      pages={[
        <div key="account" className={SCREEN}>
          <div className="card p-4">
            <p className="label">Signed in as</p>
            <p className="mt-1 font-semibold text-ink">{user.name}</p>
            <p className="break-all font-mono text-[13px] text-steel">{user.email}</p>
            <span className={`mt-2 inline-block px-1.5 py-0.5 font-mono text-[12px] font-bold tracking-wider text-white ${user.role === 'member' ? 'bg-steel' : 'bg-forest'}`}>
              {ROLE_LABEL[user.role]}
            </span>
          </div>
          <p className="text-[15px] leading-snug text-steel">
            {isAdmin(user)
              ? 'You have admin access. The Admin page manages the Pl@ntNet keys the scanner uses.'
              : 'Your account lets you sign in on any device. Admin access is granted by the project’s server settings.'}
          </p>
          <div className="mt-auto">
            <button type="button" className="btn-outline w-full" onClick={onSignOut}>
              Sign Out
            </button>
          </div>
        </div>,
        <div key="password" className={SCREEN}>
          <ChangePassword />
        </div>,
        <div key="delete" className={SCREEN}>
          <DeleteAccount user={user} onDeleted={onSignOut} />
        </div>,
      ]}
      titles={['Account', 'Password', 'Delete']}
    />
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ text: string; tone: 'error' | 'ok' }>({ text: '', tone: 'ok' });
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.changePassword(current, next);
      setMsg({ text: 'Password updated.', tone: 'ok' });
      setCurrent('');
      setNext('');
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : 'Could not change the password.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {msg.text && (
        <p role="status" className={`border p-2.5 text-[15px] ${msg.tone === 'error' ? 'border-rust bg-rust-50 text-rust' : 'border-moss bg-moss-50 text-moss'}`}>
          {msg.text}
        </p>
      )}
      <label className="block">
        <span className="label">Current password</span>
        <input className="field mt-1" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">New password (10+ characters)</span>
        <input className="field mt-1" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </label>
      <button type="submit" className="btn-primary w-full" disabled={busy || !current || next.length < 10}>
        {busy ? 'Updating…' : 'Update Password'}
      </button>
    </form>
  );
}

function DeleteAccount({ user, onDeleted }: { user: AdminUser; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user.role === 'owner') {
    return <p className="text-[15px] leading-snug text-steel">The owner account cannot be deleted from the app.</p>;
  }
  async function remove(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (await adminApi.deleteAccount({ confirm: value })) {
        window.alert('Your account is deleted. To also remove NativeWatch from your Apple Account: open Settings, tap your name, then Sign in with Apple.');
      }
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the account.');
      setBusy(false);
    }
  }
  return (
    <>
      <h2 className="text-[17px] font-semibold text-forest">Delete my account</h2>
      <p className="text-[15px] leading-snug text-steel">
        This permanently removes your account, your saved scans and your sign-in details from our server. Photos were never stored. It cannot be undone.
      </p>
      {open ? (
        <form onSubmit={remove} className="space-y-3">
          <label className="block">
            <span className="label">Type DELETE to confirm</span>
            <input className="field mt-1" autoComplete="off" autoCapitalize="characters" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          {error && <p role="alert" className="border border-rust bg-rust-50 p-2 text-[14px] text-rust">{error}</p>}
          <button type="submit" className="btn-rust w-full" disabled={busy || value !== 'DELETE'}>
            {busy ? 'Deleting…' : 'Permanently delete my account'}
          </button>
          <button type="button" className="btn-outline w-full" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </button>
        </form>
      ) : (
        <button type="button" className="btn-outline mt-auto w-full border-rust text-rust" onClick={() => setOpen(true)}>
          Delete my account…
        </button>
      )}
    </>
  );
}
