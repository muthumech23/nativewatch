import type { ReactNode } from 'react';
import { REGISTRY_META, currentCounty, useRegistry } from '../data/lakeCountyDatabase';
import { BRAND } from '../brand';
import { Pager } from './Pager';
import { PoweredByPlantNet } from './PoweredByPlantNet';
import type { TabId } from '../types';

interface Props {
  onNavigate: (t: TabId) => void;
}

const SOURCES = REGISTRY_META.compiledFrom;

export function AboutPage({ onNavigate }: Props) {
  const registry = useRegistry();
  // Screen 1: who we are and what the app does.
  const story = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      <h1 className="text-[22px] font-semibold tracking-tight text-forest">About Us</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink">{BRAND.mission}</p>
      <p className="mt-2 text-[15px] leading-relaxed text-steel">
        {BRAND.fullName} currently serves {BRAND.region}. It helps people recognise the invasive plants that crowd out native habitat,
        record where they are, and choose native plants that feed local pollinators and birds.
      </p>
    </div>
  );

  // Screen 2: what the app does.
  const work = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-5 sm:pb-8">
      <Block title="What we do" first>
        <ul className="space-y-2">
          {[
            'Help residents identify a plant from a photo, with a confidence score.',
            `Check the result against our ${registry.invasives.length}-species ${currentCounty(registry).name} invasive list.`,
            'Prepare EDDMapS sightings with location, species and infestation density.',
            'Suggest native replacements matched to sun, soil and the wildlife they support.',
          ].map((t) => (
            <Bullet key={t}>{t}</Bullet>
          ))}
        </ul>
      </Block>

    </div>
  );

  // Screen 3: who runs the project.
  const who = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-5 sm:pb-8">
      <Block title="Who we are" first>
        <p className="rounded-sm border border-forest bg-forest-50 p-3 text-[15px] font-semibold leading-snug text-forest">
          {BRAND.builtBy}, {BRAND.program} 2026, for {BRAND.region}.
        </p>
        <p className="mt-3 text-[15px] leading-relaxed text-ink">
          {BRAND.fullName} is a {BRAND.org} project to support biodiversity in our local community. Volunteer admins, named by the
          project owner, keep each county’s invasive list up to date and look after the plant-identification service. Anyone can scan
          for free, and anyone can create an account.
        </p>
      </Block>
    </div>
  );

  // Education notice and independence from the organizations we name.
  const notice = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-5 sm:pb-8">
      <Block title="For education only" first>
        <p className="text-[15px] leading-relaxed text-ink">
          NativeWatch is a free project made by middle school students to help people learn about plants. Results can be wrong and are not
          professional advice. Confirm with an expert before you touch, remove or report a plant, and never eat one because of this app.
        </p>
        <p className="mt-3 text-[13px] leading-snug text-steel">
          This is an independent project. It is not sponsored or endorsed by FIRST, the LEGO Group, Pl@ntNet, EDDMapS, or any county, forest
          preserve district or school. Names and trademarks belong to their owners.
        </p>
      </Block>
    </div>
  );

  // Screen 3: where the data comes from.
  const sources = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-5 sm:pb-8">
      <Block title="Where the data comes from" first>
        <p className="text-[15px] leading-relaxed text-ink">Our invasive list is maintained by community admins, starting from:</p>
        <ul className="mt-2 space-y-2">
          {SOURCES.map((s) => (
            <Bullet key={s}>{s}</Bullet>
          ))}
        </ul>
        <p className="mt-3 text-[13px] leading-snug text-steel">
          {registry.source === 'server' ? `List last updated ${registry.revision}.` : 'Showing the offline copy of the list.'} Plant
          identification is provided by Pl@ntNet. Field Test Specimens are practice scans with saved reference results; every
          scan of your own photo is a real Pl@ntNet identification.
        </p>
        <PoweredByPlantNet className="mt-2" />
      </Block>

    </div>
  );

  // Screen 4: how your data is handled, and next steps.
  const data = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-5 sm:pb-8">
      <Block title="Your data" first>
        <ul className="space-y-2">
          <Bullet>Guests: scans aren’t saved anywhere. Photos are sent for identification only when you run a scan.</Bullet>
          <Bullet>
            Signed in: each live scan’s species, confidence and location are saved to your account so admins can track invasive plants
            across the county. Photos are not stored.
          </Bullet>
          <Bullet>EDDMapS receipts and photo thumbnails stay in your browser. You can export or clear them in the Field Log.</Bullet>
        </ul>
      </Block>
    </div>
  );

  // Next steps: with the section above when it fits.
  const next = (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-5 sm:pb-8">
      <div className="mt-auto grid gap-2 sm:grid-cols-2">
        <button type="button" className="btn-primary w-full" onClick={() => onNavigate('scanner')}>
          Start a Scan
        </button>
        <button type="button" className="btn-outline w-full" onClick={() => onNavigate('contact')}>
          Contact Us
        </button>
      </div>
      <p className="flex justify-center gap-5 pt-2 text-[14px] text-forest underline underline-offset-2">
        <button type="button" className="min-h-[40px]" onClick={() => onNavigate('terms')}>Terms of Use</button>
        <button type="button" className="min-h-[40px]" onClick={() => onNavigate('privacy')}>Privacy Policy</button>
      </p>
    </div>
  );

  return <Pager pages={[story, work, who, notice, sources, data, next]} titles={['Our mission', 'What we do', 'Who we are', 'Education only', 'Data sources', 'Your data', 'Next steps']} />;
}

function Block({ title, children, first = false }: { title: string; children: ReactNode; first?: boolean }) {
  return (
    <section className={first ? '' : 'mt-6'}>
      <div className="mb-2 border-b border-ink pb-1.5">
        <h2 className="text-[15px] font-semibold uppercase tracking-wide text-forest">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2 text-[15px] leading-snug text-ink">
      <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-forest" />
      <span>{children}</span>
    </li>
  );
}
