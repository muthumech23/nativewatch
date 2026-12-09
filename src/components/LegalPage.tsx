import { BRAND } from '../brand';
import { PRIVACY, TERMS, type LegalSection } from '../data/legal';
import { Pager } from './Pager';
import type { TabId } from '../types';

interface Props {
  doc: 'terms' | 'privacy';
  onNavigate: (t: TabId) => void;
}

const DOCS = {
  terms: { title: 'Terms of Use', sections: TERMS, other: 'privacy' as const, otherLabel: 'Read the Privacy Policy' },
  privacy: { title: 'Privacy Policy', sections: PRIVACY, other: 'terms' as const, otherLabel: 'Read the Terms of Use' },
};

/** Terms of Use / Privacy Policy. One Pager section per heading; the Pager fits as many as the screen holds. */
export function LegalPage({ doc, onNavigate }: Props) {
  const d = DOCS[doc];
  const groups: LegalSection[][] = d.sections.map((s) => [s]);
  const pages = groups.map((g, i) => (
    <div key={i} className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-4 sm:pb-8">
      {i === 0 && (
        <header className="mb-3">
          <h1 className="text-[22px] font-semibold tracking-tight text-forest">{d.title}</h1>
          <p className="mt-1 text-[13px] text-steel">
            {BRAND.fullName} · Last updated {BRAND.legalUpdated}
          </p>
        </header>
      )}
      {g.map((s) => (
        <section key={s.title} className="mb-4">
          <h2 className="border-b border-ink pb-1 text-[15px] font-semibold text-forest">{s.title}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-ink">{s.body}</p>
        </section>
      ))}
      {i === groups.length - 1 && (
        <div className="mt-auto grid gap-2 pt-3 sm:grid-cols-2">
          <button type="button" className="btn-outline w-full" onClick={() => onNavigate(d.other)}>
            {d.otherLabel}
          </button>
          <button type="button" className="btn-outline w-full" onClick={() => onNavigate('contact')}>
            Contact Us
          </button>
        </div>
      )}
    </div>
  ));
  return <Pager pages={pages} titles={groups.map((g) => g[0].title.replace(/^\d+\.\s*/, ''))} />;
}
