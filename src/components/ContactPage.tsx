import { useState, type FormEvent } from 'react';
import { adminApi } from '../services/adminApi';
import { Pager } from './Pager';

const TOPICS = ['General question', 'Report a problem', 'Data correction', 'Partnership', 'Other'] as const;

interface Form {
  name: string;
  email: string;
  subject: (typeof TOPICS)[number];
  message: string;
  website: string;
}

const EMPTY: Form = { name: '', email: '', subject: 'General question', message: '', website: '' };

export function ContactPage() {
  const [form, setForm] = useState<Form>(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = <K extends keyof Form>(k: K) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email) || form.message.trim().length < 10) {
      setError('Enter your name, a valid email, and a message of at least 10 characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await adminApi.contact(form);
      setSent(true);
      setForm(EMPTY);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your message.');
    } finally {
      setBusy(false);
    }
  }

  // Screen 1: who to write to and the basic details.
  const details = (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-5 sm:pb-8">
      <div>
        <p className="label">Get in touch</p>
        <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-forest">Contact Us</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-steel">
          Send a question, a correction to the registry, or a partnership idea. We reply by email. For an urgent field question about herbicide
          or removal, please contact your county forest preserve district or a licensed applicator directly.
        </p>
      </div>

      {sent ? (
        <div role="status" className="card border-l-4 border-l-moss p-4">
          <p className="font-mono text-[13px] font-bold tracking-wider text-moss">✓ MESSAGE SENT</p>
          <p className="mt-1 text-[15px] leading-snug text-ink">Thanks — your message was sent. We will reply to the address you gave.</p>
          <button type="button" className="btn-outline mt-3 w-full" onClick={() => setSent(false)}>
            Send another message
          </button>
        </div>
      ) : (
        <>
          <label className="block">
            <span className="label">Full name</span>
            <input className="field mt-1" autoComplete="name" value={form.name} onChange={set('name')} />
          </label>
          <label className="block">
            <span className="label">Email</span>
            <input className="field mt-1" type="email" autoComplete="email" value={form.email} onChange={set('email')} />
          </label>
        </>
      )}
    </div>
  );

  // Screen 2: the message itself and sending.
  const message = (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-5 sm:pb-8">
      <div>
        <p className="label">Your message</p>
        <h2 className="mt-1 text-[17px] font-semibold text-forest">What would you like to tell us?</h2>
      </div>
      {!sent && (
        <>
          <label className="block">
            <span className="label">Topic</span>
            <select className="field mt-1" value={form.subject} onChange={set('subject')}>
              {TOPICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Message</span>
            <textarea className="field mt-1 min-h-[140px] py-2 max-sm:[@media(max-height:700px)]:min-h-[96px]" value={form.message} onChange={set('message')} />
          </label>
          {/* Honeypot: hidden from people, filled by bots. */}
          <input tabIndex={-1} aria-hidden="true" autoComplete="off" className="hidden" value={form.website} onChange={set('website')} />
          {error && (
            <p role="alert" className="border border-rust bg-rust-50 p-3 text-[15px] text-rust">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy ? 'Sending…' : 'Send Message'}
          </button>
          <p className="text-[13px] leading-snug text-steel">Your message is emailed to the NativeWatch project team. We use your address only to reply.</p>
        </>
      )}
      {sent && <p className="text-[15px] text-steel">Your message has been sent. Use the first screen to write another.</p>}
    </div>
  );

  // The form wraps both screens so one submit button can send everything entered on either.
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <Pager pages={[details, message]} titles={['Details', 'Message']} />
    </form>
  );
}
