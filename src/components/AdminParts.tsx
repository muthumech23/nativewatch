import { useState } from 'react';

/** Shared components of the Admin page. */

export function Banner({ text, tone = 'error' }: { text: string; tone?: 'error' | 'ok' }) {
  if (!text) return null;
  return (
    <p role="status" className={`mb-3 border p-2.5 text-[15px] ${tone === 'error' ? 'border-rust bg-rust-50 text-rust' : 'border-moss bg-moss-50 text-moss'}`}>
      {text}
    </p>
  );
}

export function SectionHead({ title, right }: { title: string; right?: string }) {
  return (
    <div className="mb-2 flex items-end justify-between border-b border-ink pb-1.5">
      <h3 className="text-[14px] font-semibold uppercase tracking-wide text-forest">{title}</h3>
      {right && <span className="font-mono text-[12px] text-steel">{right}</span>}
    </div>
  );
}

export function ConfirmButton({ label, confirmLabel, onConfirm }: { label: string; confirmLabel: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button type="button" className="btn-outline flex-1 text-[13px] text-rust" onClick={() => setArmed(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="flex flex-1 gap-1">
      <button type="button" className="btn-outline flex-1 px-2 text-[13px]" onClick={() => setArmed(false)}>
        Cancel
      </button>
      <button
        type="button"
        className="btn-rust flex-1 px-2 text-[13px]"
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
    </span>
  );
}

