import { currentCounty, useRegistry } from '../data/lakeCountyDatabase';
import type { IdentifyResult, RegistryCheck } from '../types';

export type VerifyPhase = 'plantnet' | 'registry' | 'done' | 'error';

interface Props {
  phase: VerifyPhase;
  identify?: IdentifyResult;
  registry?: RegistryCheck;
  error?: string;
}

function StatusDot({ state }: { state: 'pending' | 'running' | 'ok' | 'fail' }) {
  const cls =
    state === 'ok'
      ? 'bg-moss border-moss'
      : state === 'fail'
        ? 'bg-rust border-rust'
        : state === 'running'
          ? 'bg-white border-forest animate-blink'
          : 'bg-white border-hair';
  return <span className={`mt-1 inline-block h-3 w-3 shrink-0 border ${cls}`} />;
}

export function VerificationReceipt({ phase, identify, registry, error }: Props) {
  const county = currentCounty(useRegistry());
  const step1: 'running' | 'ok' | 'fail' = phase === 'plantnet' ? 'running' : phase === 'error' && !identify ? 'fail' : 'ok';
  const step2: 'pending' | 'running' | 'ok' | 'fail' =
    phase === 'plantnet' || (phase === 'error' && !identify) ? 'pending' : phase === 'registry' ? 'running' : 'ok';

  const statusText =
    registry?.status === 'invasive'
      ? 'CONFIRMED INVASIVE'
      : registry?.status === 'native'
        ? 'NATIVE / NON-INVASIVE'
        : 'NOT LISTED / NON-INVASIVE';

  return (
    <div className="card divide-y divide-hair">
      <div className="flex items-center justify-between px-4 py-2">
        <span className="label">Verification Receipt</span>
        {identify?.mode === 'demo' && <span className="font-mono text-[12px] tracking-wider text-steel">OFFLINE DEMO</span>}
        {identify?.mode === 'live' && <span className="font-mono text-[12px] tracking-wider text-moss">LIVE API</span>}
      </div>

      <div className="flex gap-3 px-4 py-3">
        <StatusDot state={step1} />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[13px] font-medium tracking-wider text-forest">01 // PL@NTNET API MATCH</p>
          {step1 === 'running' && <p className="mt-1 font-mono text-[13px] text-steel">Uploading frame · querying identify/all…</p>}
          {step1 === 'fail' && <p className="mt-1 text-[15px] text-rust">{error}</p>}
          {identify && (
            <div className="mt-1.5 space-y-0.5">
              <p className="font-mono text-[15px] italic text-ink">{identify.best.scientificName}</p>
              <p className="text-[15px] text-steel">{identify.best.commonName}</p>
              <p className="font-mono text-[13px] text-ink">
                CONFIDENCE <span className="font-bold">{(identify.best.score * 100).toFixed(1)}%</span>
              </p>
              {identify.reason && <p className="pt-1 font-mono text-[12px] leading-snug text-steel-light">{identify.reason}</p>}
            </div>
          )}
        </div>
      </div>

      <div className="flex gap-3 px-4 py-3">
        <StatusDot state={step2} />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[13px] font-medium tracking-wider text-forest">02 // {county.name.toUpperCase()} LIST CHECK</p>
          {step2 === 'pending' && <p className="mt-1 font-mono text-[13px] text-steel-light">Awaiting match…</p>}
          {step2 === 'running' && <p className="mt-1 font-mono text-[13px] text-steel">Cross-referencing {county.name} list…</p>}
          {step2 === 'ok' && registry && (
            <p
              className={`mt-1.5 inline-block px-2 py-1 font-mono text-[13px] font-bold tracking-wider text-white ${
                registry.status === 'invasive' ? 'bg-rust' : 'bg-moss'
              }`}
            >
              {statusText}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
