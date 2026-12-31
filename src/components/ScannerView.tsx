import { currentCounty, useRegistry } from '../data/lakeCountyDatabase';
import { CountyPicker } from './CountyPicker';
import { PoweredByPlantNet } from './PoweredByPlantNet';
import { useEffect, useRef, useState } from 'react';
import type { GeoPoint, IdentifyResult, RegistryCheck, ScanRecord, ScanSource } from '../types';
import { Reticle } from './Brand';
import { SpecimenPhoto } from './SpecimenPhoto';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';
import { VerificationReceipt, type VerifyPhase } from './VerificationReceipt';
import { FIELD_SPECIMENS, type SpecimenId } from '../data/specimens';
import { identifyPlant } from '../services/plantnetService';
import { checkRegistry } from '../data/lakeCountyDatabase';
import { PRESET_LOCATIONS, formatLat, formatLng, type GpsStatus } from '../lib/geo';
import { prepareImage } from '../lib/image';
import { uid } from '../lib/storage';
import { rememberPhoto } from '../lib/eddmaps';

type CameraState = 'off' | 'starting' | 'live' | 'error';

interface Props {
  location: GeoPoint;
  gpsStatus: GpsStatus;
  /** Signed-in people's live scans are saved to their account by the server. */
  signedIn: boolean;
  onSignIn: () => void;
  onLocate: () => void;
  onSelectLocation: (p: GeoPoint) => void;
  onComplete: (scan: ScanRecord) => void;
}

interface Frame {
  preview?: string;
  specimenId?: SpecimenId;
}

export function ScannerView({ location, gpsStatus, signedIn, onSignIn, onLocate, onSelectLocation, onComplete }: Props) {
  const county = currentCounty(useRegistry());
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureInput = useRef<HTMLInputElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [camera, setCamera] = useState<CameraState>('off');
  const [cameraMsg, setCameraMsg] = useState('');
  const [frame, setFrame] = useState<Frame | null>(null);
  const [phase, setPhase] = useState<VerifyPhase | null>(null);
  const [identify, setIdentify] = useState<IdentifyResult>();
  const [registry, setRegistry] = useState<RegistryCheck>();
  const [error, setError] = useState('');
  const [showLocations, setShowLocations] = useState(false);

  const busy = phase === 'plantnet' || phase === 'registry';

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      abortRef.current?.abort();
    },
    [],
  );

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera('error');
      setCameraMsg('Live viewfinder isn’t available here. Use “Take Photo & Scan” — it opens your phone camera.');
      return;
    }
    setCamera('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCamera('live');
    } catch {
      setCamera('error');
      setCameraMsg('Live viewfinder was blocked. Use “Take Photo & Scan” or “Upload Photo” instead.');
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamera('off');
  }

  async function runPipeline(source: ScanSource, opts: { blob?: Blob; specimenId?: SpecimenId; thumbnail?: string }) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIdentify(undefined);
    setRegistry(undefined);
    setError('');
    setPhase('plantnet');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const id = await identifyPlant({ image: opts.blob, specimenId: opts.specimenId, location: signedIn ? location : undefined, signal: ctrl.signal });
      setIdentify(id);
      setPhase('registry');
      await new Promise((r) => setTimeout(r, 650));
      const reg = checkRegistry(id.best.scientificName);
      setRegistry(reg);
      setPhase('done');
      await new Promise((r) => setTimeout(r, 900));
      if (ctrl.signal.aborted) return;
      const scanId = uid('SCAN');
      rememberPhoto(scanId, opts.blob);
      onComplete({
        id: scanId,
        timestamp: new Date().toISOString(),
        source,
        specimenId: opts.specimenId,
        thumbnail: opts.thumbnail,
        location,
        identify: id,
        registry: reg,
      });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof Error ? e.message : 'Identification failed');
      setPhase('error');
    }
  }

  async function captureFromVideo() {
    const v = videoRef.current;
    if (!v || camera !== 'live' || !v.videoWidth) return;
    const img = await prepareImage(v);
    setFrame({ preview: img.preview });
    stopCamera();
    runPipeline('camera', { blob: img.blob, thumbnail: img.thumbnail });
  }

  async function handleFile(file: File | undefined, source: ScanSource) {
    if (!file) return;
    try {
      const img = await prepareImage(file);
      setFrame({ preview: img.preview });
      stopCamera();
      runPipeline(source, { blob: img.blob, thumbnail: img.thumbnail });
    } catch {
      setError('Could not read that image. Try a JPEG or PNG photo.');
      setPhase('error');
    }
  }

  function runSpecimen(id: SpecimenId) {
    stopCamera();
    setFrame({ specimenId: id });
    runPipeline('specimen', { specimenId: id });
  }

  function reset() {
    abortRef.current?.abort();
    setFrame(null);
    setPhase(null);
    setIdentify(undefined);
    setRegistry(undefined);
    setError('');
  }

  const gpsLabel =
    gpsStatus === 'locating'
      ? 'ACQUIRING GPS…'
      : location.source === 'gps'
        ? `GPS LOCK${location.accuracy ? ` ±${Math.round(location.accuracy)}m` : ''}`
        : location.source === 'preset'
          ? 'MANUAL SITE'
          : gpsStatus === 'denied' || gpsStatus === 'unavailable'
            ? 'GPS OFF · DEFAULT'
            : 'DEFAULT SITE';

  // While a scan is running, the viewfinder shrinks so the verification receipt fits on the same screen.
  // Short phones (iPhone SE and similar, under 700px tall) get a smaller viewfinder so the screen still fits without scrolling.
  const viewfinderSize = phase
    ? 'h-[min(26dvh,230px)] max-sm:[@media(max-height:700px)]:h-[22dvh]'
    : 'h-[min(38dvh,380px)] max-sm:[@media(max-height:700px)]:h-[28dvh] max-sm:[@media(max-height:660px)]:!h-[24dvh]';

  const viewfinder = (
    <div className={`relative w-full shrink-0 overflow-hidden border border-ink bg-ink sm:mx-auto sm:h-auto sm:aspect-[3/4] sm:max-w-md ${viewfinderSize}`}>
      <video
        ref={videoRef}
        playsInline
        muted
        className={`absolute inset-0 h-full w-full object-cover ${camera === 'live' && !frame ? 'block' : 'hidden'}`}
      />
      {frame?.preview && <img src={frame.preview} alt="Captured plant" className="absolute inset-0 h-full w-full object-cover" />}
      {frame?.specimenId && (
        <div className="absolute inset-0">
          <SpecimenPhoto id={frame.specimenId} />
        </div>
      )}
      {!frame && camera !== 'live' && (
        <div className="absolute inset-x-0 top-[34px] bottom-[56px] flex flex-col items-center justify-center gap-2 px-8 text-center">
          {camera === 'starting' ? (
            <p className="text-[15px] text-white/85">Opening camera…</p>
          ) : (
            <>
              <svg width="40" height="40" className="max-sm:[@media(max-height:700px)]:hidden" viewBox="0 0 24 24" fill="none" stroke="#B8D98A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" />
                <path d="M5 19 13 11" />
              </svg>
              <p className="text-[17px] font-semibold text-white">Ready to scan</p>
              <p className="text-[14px] leading-snug text-white/80 max-sm:[@media(max-height:700px)]:hidden">Photograph one leaf, flower or stem up close, then tap “Take Photo &amp; Scan” below.</p>
              <button type="button" onClick={startCamera} className="min-h-[44px] text-[13px] text-white/70 underline underline-offset-2">
                Or aim with a live viewfinder
              </button>
              {camera === 'error' && <p className="text-[13px] leading-snug text-white/80">{cameraMsg}</p>}
            </>
          )}
        </div>
      )}

      {(frame || camera === 'live') && (
        <div className="absolute inset-x-0 top-[30px] bottom-[52px]">
          <Reticle active={busy} />
        </div>
      )}
      {busy && <div className="absolute inset-x-6 h-px animate-scan bg-[#B8D98A] shadow-[0_0_0_1px_rgba(184,217,138,0.25)]" />}

      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-3 py-2 font-mono text-[12px] tracking-[0.12em] text-white">
        <span className="bg-ink/70 px-1.5 py-0.5">
          {busy ? '● ANALYZING' : camera === 'live' && !frame ? '● LIVE' : frame ? '■ PHOTO' : '○ READY'}
        </span>
        <span className="bg-ink/70 px-1.5 py-0.5">NATIVEWATCH</span>
      </div>
      <div className="absolute inset-x-0 bottom-0 bg-ink/75 px-3 py-2 font-mono text-[12px] leading-relaxed tracking-wider text-white">
        <div className="flex justify-between gap-2">
          <span className={location.source === 'gps' ? 'text-[#B8D98A]' : 'text-white/85'}>{gpsLabel}</span>
          <span className="text-white/70">{county.name.toUpperCase()}</span>
        </div>
        <div>
          {formatLat(location.lat)} · {formatLng(location.lng)}
        </div>
      </div>
    </div>
  );

  // Screen 1 while idle: the camera and the capture buttons.
  const scanPage = (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8 max-sm:[@media(max-height:700px)]:gap-2 max-sm:[@media(max-height:700px)]:pt-3 max-sm:[@media(max-height:660px)]:!gap-1.5 max-sm:[@media(max-height:660px)]:!pb-2">
      {/* While a scan runs on a short phone, the heading makes room for the verification receipt. */}
      <div className={`flex items-start justify-between gap-2 ${phase ? 'max-sm:[@media(max-height:700px)]:hidden' : ''}`}>
        <div>
          <p className="label max-sm:[@media(max-height:660px)]:hidden">{county.name}, {county.state} // Plant Scanner</p>
          <h1 className="mt-1 text-[22px] font-semibold leading-tight tracking-tight text-forest">Scan any plant</h1>
        </div>
        <PoweredByPlantNet className="shrink-0" />
      </div>

      {viewfinder}

      {phase ? (
        <div className="space-y-3">
          <VerificationReceipt phase={phase} identify={identify} registry={registry} error={error} />
          {(phase === 'error' || busy) && (
            <button type="button" className="btn-outline w-full" onClick={reset}>
              {busy ? 'Cancel Scan' : 'Retake / New Scan'}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            className="btn-primary min-h-[56px] w-full text-base"
            onClick={() => (camera === 'live' ? captureFromVideo() : captureInput.current?.click())}
          >
            <span className="inline-block h-4 w-4 border-2 border-white" />
            {camera === 'live' ? 'Capture & Scan' : 'Take Photo & Scan'}
          </button>
          <button type="button" className="btn-outline w-full" onClick={() => uploadInput.current?.click()}>
            Upload Photo from Library
          </button>
          {!signedIn && (
            <p className="text-center text-[13px] leading-snug text-steel">
              Scanning as a guest: results aren’t saved.{' '}
              <button type="button" onClick={onSignIn} className="min-h-[44px] font-medium text-forest underline underline-offset-2">
                Sign in to save scans
              </button>
            </p>
          )}
          {camera === 'live' && (
            <button type="button" className="btn w-full border-transparent font-mono text-[13px] text-steel" onClick={stopCamera}>
              STOP CAMERA
            </button>
          )}
          <input ref={captureInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { handleFile(e.target.files?.[0], 'camera'); e.target.value = ''; }} />
          <input ref={uploadInput} type="file" accept="image/*" className="hidden" onChange={(e) => { handleFile(e.target.files?.[0], 'upload'); e.target.value = ''; }} />
        </div>
      )}
    </div>
  );

  // Screens 2-3: the field test specimens, two per screen, each with a real photo.
  const specimenGroups = chunk(FIELD_SPECIMENS, 2);
  const specimenPages = specimenGroups.map((group, gi) => (
    <div key={`spec-${gi}`} className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8">
      {gi === 0 && (
        <div>
          <p className="label">No plant nearby?</p>
          <h2 className="text-[17px] font-semibold text-forest">Field Test Specimens</h2>
          <p className="mt-1 text-[13px] text-steel">Tap a plant to run a reference scan.</p>
        </div>
      )}
      <ul className="card divide-y divide-hair">
        {group.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => runSpecimen(s.id)} className="flex min-h-[88px] w-full items-center gap-3 px-3 py-2 text-left active:bg-forest-50">
              <span className="h-[68px] w-[68px] shrink-0 overflow-hidden border border-hair bg-[#E9EFDC]">
                <SpecimenPhoto id={s.id} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">{s.commonName}</span>
                <span className="block font-mono text-[13px] italic text-steel">{s.scientificName}</span>
                <span
                  className={`mt-1 inline-block border px-1.5 py-0.5 font-mono text-[12px] font-bold tracking-wider ${
                    s.role === 'Invasive' ? 'border-rust text-rust' : 'border-moss text-moss'
                  }`}
                >
                  {s.role === 'Invasive' ? 'INVASIVE' : 'NATIVE CONTROL'}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {gi === specimenGroups.length - 1 && (
        <p className="text-[12px] leading-snug text-steel">
          Photos: Wikimedia Commons. {FIELD_SPECIMENS.map((s) => `${s.commonName}: ${s.photoCredit}`).join('. ')}.
        </p>
      )}
    </div>
  ));

  // Screen 3: where the sighting is recorded.
  const locationPage = (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8">
      <div>
        <p className="label">Location Spotted</p>
        <h2 className="text-[17px] font-semibold text-forest">Where this scan is recorded</h2>
      </div>
      <CountyPicker />
      <div className="card">
        <div className="flex items-start justify-between gap-3 p-3">
          <div className="min-w-0">
            <p className="font-mono text-[15px] text-ink">{formatLat(location.lat)}</p>
            <p className="font-mono text-[15px] text-ink">{formatLng(location.lng)}</p>
            <p className="mt-1 text-[13px] leading-snug text-steel">{location.label}</p>
          </div>
          <button type="button" onClick={onLocate} disabled={gpsStatus === 'locating'} className="btn-outline shrink-0 px-3 font-mono text-[12px]">
            {gpsStatus === 'locating' ? 'LOCATING…' : 'USE GPS'}
          </button>
        </div>
        {(gpsStatus === 'denied' || gpsStatus === 'unavailable') && (
          <p className="border-t border-hair px-3 py-2 text-[13px] leading-snug text-steel">
            Device GPS isn’t available here — pick the nearest site below.
          </p>
        )}
        <button
          type="button"
          onClick={() => setShowLocations((v) => !v)}
          className="flex min-h-[48px] w-full items-center justify-between border-t border-hair px-3 text-left font-mono text-[13px] tracking-wider text-forest"
          aria-expanded={showLocations}
        >
          <span>SELECT LOCAL SITE</span>
          <span>{showLocations ? '−' : '+'}</span>
        </button>
        {showLocations && (
          <ul className="divide-y divide-hair border-t border-hair">
            {PRESET_LOCATIONS.map((p) => {
              const active = p.label === location.label;
              return (
                <li key={p.label}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectLocation(p);
                      setShowLocations(false);
                    }}
                    className={`flex min-h-[56px] w-full flex-col items-start justify-center px-3 text-left ${active ? 'bg-forest-50' : ''}`}
                  >
                    <span className="text-[15px] text-ink">{p.label}</span>
                    <span className="font-mono text-[12px] text-steel">
                      {p.lat.toFixed(3)}, {p.lng.toFixed(3)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );

  // While a scan runs or its result is showing, the scan screen is the only page.
  const pages = phase ? [scanPage] : [scanPage, ...specimenPages, locationPage];
  const titles = phase ? ['Scan'] : ['Scan', ...specimenGroups.map((_, i) => (i === 0 ? 'Specimens' : `Specimens ${i + 1}`)), 'Location'];

  // The camera screen always stands alone, so its buttons stay at the bottom where a thumb expects them.
  return <Pager pages={pages} titles={titles} solo={[0]} />;
}
