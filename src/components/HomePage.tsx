import { currentCounty, setCounty, useRegistry } from '../data/lakeCountyDatabase';
import { WORKFLOW_STEPS } from './WorkflowGuide';
import { BrandMark } from './Brand';
import { Pager } from './Pager';
import { chunk } from '../lib/chunk';
import { BRAND } from '../brand';
import { isNative } from '../lib/native';
import type { AdminUser } from '../services/adminApi';
import type { TabId } from '../types';

interface Props {
  onNavigate: (t: TabId) => void;
  user: AdminUser | null;
  online: boolean;
  onSignIn: () => void;
}

const SCREEN = 'flex min-h-0 flex-1 flex-col px-4 pb-4 pt-6 sm:pb-8';

function Heading({ children }: { children: string }) {
  return (
    <div className="mb-3 border-b border-ink pb-1.5">
      <h2 className="text-[15px] font-semibold uppercase tracking-wide text-forest">{children}</h2>
    </div>
  );
}

const OPEN_TO_ALL = ['Scan and identify any plant', 'Check it against your county’s invasive list', 'Native replacement ideas', 'Plant guide and invasive list'];
const MEMBERS = ['Scans saved to your account', 'Personal Field Log and exports', 'EDDMapS report sheet for invasives', 'More scans a day (guests get 10 free a day)'];

export function HomePage({ onNavigate, user, online, onSignIn }: Props) {
  const reg = useRegistry();
  const { invasives } = reg;
  const cur = currentCounty(reg);
  const tier1Count = invasives.filter((e) => e.tier === 1).length;

  // Screen 1: who we are, where we work, and the main action.
  const hero = (
    <div className={SCREEN}>
      <p className="inline-flex items-center gap-2 self-start border border-forest bg-forest-50 px-2 py-1 font-mono text-[12px] font-medium tracking-[0.12em] text-forest">
        <span className="h-2 w-2 animate-blink bg-moss" aria-hidden="true" />
        NOW SERVING
        <select
          aria-label="My county"
          value={cur.id}
          onChange={(e) => setCounty(e.target.value)}
          className="min-h-[28px] cursor-pointer border-0 bg-transparent py-0 pl-0 pr-5 font-mono text-[12px] font-bold uppercase tracking-[0.12em] text-forest"
        >
          {reg.counties.filter((c) => c.active).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}, {c.state}
            </option>
          ))}
        </select>
      </p>
      <div className="mt-4 flex items-center gap-2 text-forest">
        <BrandMark size={28} />
        <p className="text-[15px] font-semibold tracking-tight">
          {BRAND.org} <span className="font-normal text-steel">·</span> {BRAND.appName}
        </p>
      </div>
      <h1 className="mt-2 text-[30px] font-semibold leading-[1.12] tracking-tight text-forest">{BRAND.slogan}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink">{BRAND.mission}</p>

      <div className="mt-auto grid gap-2 pt-6 sm:grid-cols-2">
        <button type="button" className="btn-primary min-h-[52px] w-full text-base" onClick={() => onNavigate('scanner')}>
          Scan a Plant
        </button>
        <button type="button" className="btn-outline w-full" onClick={() => onNavigate('guide')}>
          How It Works
        </button>
      </div>
      {!isNative() && (
        <a href="/download/android" download className="btn-outline mt-2 flex w-full items-center justify-center gap-2">
          <span aria-hidden="true">⬇</span> Download for Android
        </a>
      )}
      {!user && online && (
        <p className="mt-3 text-center text-[13px] text-steel">
          Free to use, no account needed.{' '}
          <button type="button" onClick={onSignIn} className="min-h-[44px] font-medium text-forest underline underline-offset-2">
            Sign in to save your scans
          </button>
        </p>
      )}
      {user && <p className="mt-3 text-center text-[13px] text-steel">Welcome back, {user.name.split(' ')[0]}. Your scans are saved to your account.</p>}
    </div>
  );

  // Screen 2: why biodiversity and native plants matter here.
  // One small section per card (heading on the first), so the Pager fits as many as the screen holds.
  const whyCards = [
    {
      t: 'Native plants hold our ecosystem together',
      b: 'Local bees, butterflies and birds depend on plants that grew here first. A single native oak supports hundreds of insect species.',
    },
    {
      t: 'Invasive plants crowd them out',
      b: 'Species like buckthorn and garlic mustard spread fast, shade out wildflowers and leave woods and yards with less life.',
    },
    {
      t: 'Neighbors can turn it around',
      b: 'Finding invasives early and replacing them with natives is one of the most useful things a resident can do for local biodiversity.',
    },
  ].map((x, i) => (
    <div key={x.t} className={i === 0 ? SCREEN : `${SCREEN} !pt-4`}>
      {i === 0 && <Heading>Why it matters</Heading>}
      <div className="card border-l-4 border-l-moss p-3">
        <p className="text-[15px] font-semibold text-ink">{x.t}</p>
        <p className="mt-0.5 text-[15px] leading-snug text-steel">{x.b}</p>
      </div>
    </div>
  ));

  // The list in numbers: shares the screen above when it fits, otherwise moves to the next one.
  const stats = (
    <div className={SCREEN}>
      <div className="grid grid-cols-2 border border-hair bg-white">
        <div className="border-r border-hair px-3 py-2.5">
          <p className="font-mono text-[22px] font-semibold text-forest">{invasives.length}</p>
          <p className="text-[12px] leading-snug text-steel">invasive species on our community list</p>
        </div>
        <div className="px-3 py-2.5">
          <p className="font-mono text-[22px] font-semibold text-rust">{tier1Count}</p>
          <p className="text-[12px] leading-snug text-steel">priority species to remove first</p>
        </div>
      </div>
    </div>
  );

  // The five steps of a scan, one small section each (heading on the first) so the Pager can fit them to the screen.
  const workflow = chunk(WORKFLOW_STEPS, 1).map((group, gi) => (
    <div key={gi} className={gi === 0 ? SCREEN : `${SCREEN} !pt-4`}>
      {gi === 0 && <Heading>How it works</Heading>}
      <ol className="space-y-2.5">
        {group.map((step) => (
          <li key={step.n} className="card flex gap-3 p-3">
            <span className="font-mono text-[13px] font-bold text-moss">{step.n}</span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-ink">{step.title}</p>
              <p className="mt-0.5 text-[15px] leading-snug text-steel">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  ));

  // Screen 5: what is open to everyone and what an account adds.
  const access = (
    <div className={SCREEN}>
      <Heading>Use it your way</Heading>
      <div className="grid gap-2 sm:grid-cols-2">
        {[
          { title: 'Open to everyone', items: OPEN_TO_ALL, tone: 'border-l-moss' },
          { title: 'With a free account', items: MEMBERS, tone: 'border-l-forest' },
        ].map((col) => (
          <div key={col.title} className={`card border-l-4 ${col.tone} p-3`}>
            <p className="label">{col.title}</p>
            <ul className="mt-1.5 space-y-1">
              {col.items.map((i) => (
                <li key={i} className="flex gap-2 text-[15px] leading-snug text-ink">
                  <span className="text-moss">✓</span>
                  {i}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {!user && online && (
        <button type="button" className="btn-primary mt-auto w-full" onClick={onSignIn}>
          Sign In or Create a Free Account
        </button>
      )}
    </div>
  );

  // Screen 6: where to go next.
  const explore = (
    <div className={SCREEN}>
      <Heading>Explore</Heading>
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          { id: 'guide' as const, title: 'Plant Guide', text: 'Your county’s invasive list, how to identify each one and when to remove it.' },
          { id: 'about' as const, title: 'About Us', text: `Who runs ${BRAND.fullName} and where our data comes from.` },
          { id: 'contact' as const, title: 'Contact Us', text: 'Ask a question, suggest a plant for the list or propose a partnership.' },
        ].map((c) => (
          <button key={c.id} type="button" onClick={() => onNavigate(c.id)} className="card flex min-h-[64px] flex-col items-start gap-1 p-4 text-left">
            <span className="text-[15px] font-semibold text-forest">{c.title} →</span>
            <span className="text-[14px] leading-snug text-steel">{c.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
  const exploreNote = (
    <div className={SCREEN}>
      <p className="mt-auto text-[13px] leading-snug text-steel">
        Currently serving {BRAND.region} only. Our invasive list is a community field reference, not a legal list. Confirm herbicide plans
        with your county forest preserve district or a licensed applicator.
      </p>
    </div>
  );

  return (
    <Pager
      pages={[hero, ...whyCards, stats, ...workflow, access, explore, exploreNote]}
      titles={['Welcome', ...whyCards.map(() => 'Why it matters'), 'By the numbers', ...workflow.map(() => 'How it works'), 'Your access', 'Explore', 'Explore']}
      solo={[0]}
    />
  );
}
