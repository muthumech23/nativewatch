import { useState, type ReactElement } from 'react';

interface Step {
  n: string;
  title: string;
  body: string;
  detail: string;
  icon: ReactElement;
}

const stroke = { stroke: 'currentColor', strokeWidth: 1.6, fill: 'none' } as const;

export const WORKFLOW_STEPS: Step[] = [
  {
    n: '01',
    title: 'Scan',
    body: 'Take a photo of a plant with the app.',
    detail: 'Frame leaves, flowers or fruit inside the reticle. GPS coordinates are captured automatically so every sighting is mapped.',
    icon: (
      <svg viewBox="0 0 48 48" className="h-10 w-10" {...stroke}>
        <path d="M6 14V6h8M34 6h8v8M42 34v8h-8M14 42H6v-8" />
        <circle cx="24" cy="24" r="7" />
        <path d="M24 13v4M24 31v4M13 24h4M31 24h4" />
      </svg>
    ),
  },
  {
    n: '02',
    title: 'Double-Check',
    body: 'The app checks the identification against the Pl@ntNet API and compares the results with an invasive plant list from the local county.',
    detail: 'Two independent checks: a botanical match from Pl@ntNet with a confidence score, then a cross-reference against the county invasive list our community admins maintain.',
    icon: (
      <svg viewBox="0 0 48 48" className="h-10 w-10" {...stroke}>
        <rect x="6" y="8" width="36" height="12" />
        <rect x="6" y="28" width="36" height="12" />
        <path d="M11 14l3 3 5-6M11 34l3 3 5-6M25 14h12M25 34h12" />
      </svg>
    ),
  },
  {
    n: '03',
    title: 'Report',
    body: 'If an invasive plant is identified with sufficient confidence, the app helps you report it to EDDMapS.',
    detail: 'Signed in, with a live identification at 75% confidence or higher, a pre-filled EDDMapS report sheet opens with your coordinates, species and infestation density.',
    icon: (
      <svg viewBox="0 0 48 48" className="h-10 w-10" {...stroke}>
        <path d="M10 6h20l8 8v28H10z" />
        <path d="M30 6v8h8M16 22h16M16 28h16M16 34h10" />
      </svg>
    ),
  },
  {
    n: '04',
    title: 'Native Plant Suggestions',
    body: 'The app suggests native plants you can grow in place of the invasive ones you remove.',
    detail: 'Each invasive comes with native Illinois replacements matched to sun, soil and the wildlife they support.',
    icon: (
      <svg viewBox="0 0 48 48" className="h-10 w-10" {...stroke}>
        <path d="M24 42V20" />
        <path d="M24 26c-8 0-12-5-12-12 8 0 12 5 12 12zM24 22c0-8 5-13 13-13 0 8-5 13-13 13z" />
        <path d="M12 42h24" />
      </svg>
    ),
  },
  {
    n: '05',
    title: 'Help the Community',
    body: 'Our goal is to make invasive plant identification easier, prevent their spread, and help native plants thrive across Lake and Cook County.',
    detail: 'Every report adds a data point that helps your county forest preserve district and neighbors target removal where it matters most.',
    icon: (
      <svg viewBox="0 0 48 48" className="h-10 w-10" {...stroke}>
        <circle cx="16" cy="16" r="5" />
        <circle cx="32" cy="16" r="5" />
        <path d="M6 38c0-6 4-10 10-10s10 4 10 10M22 38c0-6 4-10 10-10s10 4 10 10" />
      </svg>
    ),
  },
];

interface Props {
  onFinish?: () => void;
  finishLabel?: string;
}

export function WorkflowGuide({ onFinish, finishLabel = 'Start Scanning' }: Props) {
  const [i, setI] = useState(0);
  const step = WORKFLOW_STEPS[i];
  const last = i === WORKFLOW_STEPS.length - 1;

  return (
    <div>
      <div className="grid grid-cols-5 border border-hair bg-white" role="tablist" aria-label="Workflow steps">
        {WORKFLOW_STEPS.map((s, idx) => {
          const active = idx === i;
          const done = idx < i;
          return (
            <button
              key={s.n}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => setI(idx)}
              className={`min-h-[44px] border-r border-hair font-mono text-[15px] last:border-r-0 ${
                active ? 'bg-forest text-white' : done ? 'bg-forest-50 text-forest' : 'text-steel'
              }`}
            >
              {s.n}
            </button>
          );
        })}
      </div>

      <div className="card mt-2 p-4" role="tabpanel">
        <div className="flex items-start justify-between">
          <span className="label">Step {step.n} / 05</span>
          <span className="text-forest">{step.icon}</span>
        </div>
        <h3 className="mt-1.5 text-[22px] font-semibold tracking-tight text-forest">{step.title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-ink">{step.body}</p>
        <p className="mt-2 border-l-2 border-forest pl-3 text-[15px] leading-relaxed text-steel">{step.detail}</p>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="btn-outline" disabled={i === 0} onClick={() => setI((v) => Math.max(0, v - 1))}>
          ← Previous
        </button>
        {last ? (
          <button type="button" className="btn-primary" onClick={onFinish} disabled={!onFinish}>
            {finishLabel} →
          </button>
        ) : (
          <button type="button" className="btn-primary" onClick={() => setI((v) => v + 1)}>
            Next →
          </button>
        )}
      </div>
    </div>
  );
}

export function OnboardingModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] sm:items-center" role="dialog" aria-modal="true" aria-label="How it works">
      <div className="max-h-full w-full overflow-y-auto border border-hair bg-alabaster p-4">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="label">NativeWatch // Field Briefing</p>
            <h2 className="mt-1 text-xl font-semibold text-forest">How the scanner works</h2>
          </div>
          <button type="button" onClick={onClose} className="btn-outline min-w-[44px] px-3 font-mono text-[13px]">
            SKIP
          </button>
        </div>
        <WorkflowGuide onFinish={onClose} />
        <p className="mt-3 text-[13px] leading-snug text-steel">
          For education only. Results can be wrong: never eat a plant or remove one based only on this app. Under 18? Use it with a parent’s permission.
        </p>
      </div>
    </div>
  );
}
