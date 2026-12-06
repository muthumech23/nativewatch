import { Children, createContext, isValidElement, useContext, useState, type ReactNode } from 'react';

const PagerGo = createContext<(page: number) => void>(() => undefined);
/** Lets content inside a Pager jump to another screen (0-based), e.g. a "More info" button. */
export const usePagerGo = () => useContext(PagerGo);

interface Props {
  /** Each entry is one screen. Content must fit one phone screen; add more entries rather than scrolling. */
  pages?: ReactNode[];
  /** Alternative to `pages`: children split into screens wherever a <PageBreak /> sits. */
  children?: ReactNode;
  /** Optional names shown beside the page counter, e.g. "Specimens". */
  titles?: string[];
}

/** Above this many screens the page counter shows a progress bar instead of one dot per screen. */
const DOT_LIMIT = 6;

/** Marks where one screen ends and the next begins, when using Pager's children form. */
export function PageBreak() {
  return null;
}

function splitAtBreaks(children: ReactNode): ReactNode[] {
  const groups: ReactNode[][] = [[]];
  for (const child of Children.toArray(children)) {
    if (isValidElement(child) && child.type === PageBreak) groups.push([]);
    else groups[groups.length - 1].push(child);
  }
  return groups
    .filter((g) => g.length > 0)
    .map((g, i) => (
      <div key={i} className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:pb-8">
        {g}
      </div>
    ));
}

/**
 * Phones: one page at a time, filling the space between the top bar and the bottom tabs, with Back / Next controls.
 * Wider screens (sm and up): every page is stacked in normal document flow, so nothing is hidden on desktop.
 */
export function Pager({ pages: pagesProp, children, titles }: Props) {
  const pages = pagesProp ?? splitAtBreaks(children);
  const [index, setIndex] = useState(0);
  const last = pages.length - 1;
  const current = Math.min(index, last);
  const go = (i: number) => setIndex(Math.max(0, Math.min(last, i)));

  return (
    <PagerGo.Provider value={go}>
    <div className="flex min-h-0 flex-1 flex-col sm:block">
      {pages.map((page, i) => (
        <div
          key={i}
          className={`${i === current ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col overflow-y-auto sm:flex sm:flex-none sm:overflow-visible sm:pb-2`}
          data-page={i + 1}
        >
          {page}
        </div>
      ))}

      {pages.length > 1 && (
        <nav aria-label="Page navigation" className="flex shrink-0 items-center gap-2 border-t border-hair bg-white px-3 py-2 sm:hidden">
          <button type="button" className="btn-outline min-h-[44px] px-3 text-[15px]" onClick={() => go(current - 1)} disabled={current === 0}>
            ← Back
          </button>
          <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
            {pages.length <= DOT_LIMIT ? (
              <div className="flex items-center gap-1.5">
                {pages.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => go(i)}
                    aria-label={`Go to page ${i + 1}`}
                    aria-current={i === current ? 'step' : undefined}
                    className="flex h-8 w-6 items-center justify-center"
                  >
                    <span className={`h-2 w-2 ${i === current ? 'bg-forest' : 'bg-hair'}`} />
                  </button>
                ))}
              </div>
            ) : (
              <div className="h-1.5 w-full max-w-[160px] bg-hair" aria-hidden="true">
                <div className="h-full bg-forest" style={{ width: `${((current + 1) / pages.length) * 100}%` }} />
              </div>
            )}
            <span className="truncate font-mono text-[12px] tracking-wider text-steel">
              {current + 1} / {pages.length}
              {titles?.[current] ? ` · ${titles[current]}` : ''}
            </span>
          </div>
          <button type="button" className="btn-primary min-h-[44px] px-3 text-[15px]" onClick={() => go(current + 1)} disabled={current === last}>
            Next →
          </button>
        </nav>
      )}
    </div>
    </PagerGo.Provider>
  );
}
