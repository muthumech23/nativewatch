import { Children, createContext, isValidElement, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';

const PagerGo = createContext<(page: number) => void>(() => undefined);
/** Lets content inside a Pager jump to another screen (0-based, as passed in `pages`), e.g. a "More info" button. */
export const usePagerGo = () => useContext(PagerGo);

interface Props {
  /**
   * The sections, in order. On phones, neighbouring sections share a screen whenever they fit together, so a tall
   * phone needs fewer taps than a small one; a screen never scrolls unless one section alone is taller than it.
   */
  pages?: ReactNode[];
  /** Alternative to `pages`: children split into sections wherever a <PageBreak /> sits. */
  children?: ReactNode;
  /** Optional names shown beside the page counter, e.g. "Specimens". A shared screen shows its first section's name. */
  titles?: string[];
  /** Sections that always get a screen to themselves, e.g. a welcome screen with its buttons at the bottom. */
  solo?: number[];
  /** Sections that always start a new screen, e.g. the first section of a new topic. */
  breaks?: number[];
}

/** Above this many screens the page counter shows a progress bar instead of one dot per screen. */
const DOT_LIMIT = 6;

/** Marks where one section ends and the next begins, when using Pager's children form. */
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
 * Sections each carry their own top and bottom padding (pt-4 / pb-4). When two share a screen, the lower one is pulled
 * up by this much so the gap between them matches the gap inside a section.
 */
const JOIN_OVERLAP = 16;

/** Greedy packing: consecutive sections share a screen while their natural heights add up to no more than `room`. */
function pack(heights: number[], room: number, solo: number[] = [], breaks: number[] = []): number[][] {
  const screens: number[][] = [];
  let used = Infinity;
  heights.forEach((h, i) => {
    if (!solo.includes(i) && !solo.includes(i - 1) && !breaks.includes(i) && used + h - JOIN_OVERLAP <= room) {
      screens[screens.length - 1].push(i);
      used += h - JOIN_OVERLAP;
    } else {
      screens.push([i]);
      used = h;
    }
  });
  return screens;
}

const sameScreens = (a: number[][], b: number[][]) => a.length === b.length && a.every((s, i) => s.length === b[i].length && s[0] === b[i][0]);

const isWide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches;

/**
 * Phones: one screen at a time, filling the space between the top bar and the bottom tabs, with Back / Next controls.
 * Wider screens (sm and up): every section is stacked in normal document flow, so nothing is hidden on desktop.
 *
 * Every section stays mounted in the same place in the tree whichever screen it is on, so state, focus and things like
 * a running camera survive re-packing. Sections not on the current screen are laid out off-flow and invisible, which
 * is also how their heights are measured.
 */
export function Pager({ pages: pagesProp, children, titles, solo, breaks }: Props) {
  const pages = pagesProp ?? splitAtBreaks(children);
  const count = pages.length;
  const viewport = useRef<HTMLDivElement>(null);
  const sections = useRef<(HTMLDivElement | null)[]>([]);
  const [screens, setScreens] = useState<number[][]>(() => pages.map((_, i) => [i]));
  /** The section the person is looking at; the current screen is whichever one holds it. */
  const [anchor, setAnchor] = useState(0);
  const [resizeTick, setResizeTick] = useState(0);
  /** Wider screens show every section at once, so every section must be live (not inert) there. */
  const [wide, setWide] = useState(isWide);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = () => setWide(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Measure after every render, before paint: content changes (an expanded list, a new result) re-pack at once.
  // No dependency list on purpose. It only sets state when the packing really changes, so it settles after one pass.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const box = viewport.current;
    if (!box) return;
    let next: number[][];
    if (wide || count <= 1) {
      next = pages.map((_, i) => [i]);
    } else {
      const heights = sections.current.slice(0, count).map((el) => {
        if (!el) return 0;
        // Read each section's natural height: one on the current screen may be stretched to fill it, and one on
        // another screen is clipped to zero height (so it can't make this screen scroll). Restored before paint.
        const { flex, height, overflow } = el.style;
        Object.assign(el.style, { flex: '0 0 auto', height: 'auto', overflow: 'visible' });
        const h = el.offsetHeight;
        Object.assign(el.style, { flex, height, overflow });
        return h;
      });
      next = pack(heights, box.clientHeight + 1, solo, breaks);
    }
    if (!sameScreens(next, screens)) setScreens(next);
  });

  // Re-pack when the space changes (rotation, browser bars, the keyboard).
  useLayoutEffect(() => {
    const box = viewport.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    let last = box.clientHeight;
    const ro = new ResizeObserver(() => {
      if (Math.abs(box.clientHeight - last) > 1) {
        last = box.clientHeight;
        setResizeTick((t) => t + 1);
      }
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  void resizeTick;

  const valid = screens.flat().length === count ? screens : pages.map((_, i) => [i]);
  const current = Math.max(0, valid.findIndex((s) => s.includes(Math.min(anchor, count - 1))));
  const last = valid.length - 1;
  const goScreen = (s: number) => {
    const target = valid[Math.max(0, Math.min(last, s))];
    setAnchor(target[0]);
    viewport.current?.scrollTo({ top: 0 });
  };
  /** For usePagerGo: callers name a section, not a screen. */
  const goSection = (i: number) => {
    setAnchor(Math.max(0, Math.min(count - 1, i)));
    viewport.current?.scrollTo({ top: 0 });
  };
  const shown = valid[current] ?? [0];

  // Swipe left / right to change screens. Only a clearly sideways swipe counts, and not one that starts on a control
  // that drags sideways itself (a range slider, or anything marked data-no-swipe).
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    const el = e.target as HTMLElement;
    touch.current = e.touches.length === 1 && !el.closest('input[type="range"], [data-no-swipe]') ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start || valid.length < 2) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    goScreen(dx < 0 ? current + 1 : current - 1);
  };

  return (
    <PagerGo.Provider value={goSection}>
      <div className="flex min-h-0 flex-1 flex-col sm:block">
        <div
          ref={viewport}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          className="relative flex min-h-0 flex-1 flex-col overflow-y-auto sm:block sm:overflow-visible"
        >
          {pages.map((page, i) => {
            const on = wide || shown.includes(i);
            const lastOnScreen = i === shown[shown.length - 1];
            const joined = on && i !== shown[0];
            return (
              <div
                key={i}
                ref={(el) => {
                  sections.current[i] = el;
                }}
                data-page={i + 1}
                aria-hidden={on ? undefined : true}
                inert={on ? undefined : true}
                className={`flex-col sm:pb-2 ${
                  on
                    ? `flex min-h-0 ${lastOnScreen ? 'flex-1' : 'flex-none'} ${joined ? '-mt-4 sm:mt-0' : ''}`
                    : 'pointer-events-none invisible absolute inset-x-0 top-0 flex h-0 overflow-hidden'
                } sm:pointer-events-auto sm:visible sm:static sm:flex sm:h-auto sm:flex-none sm:overflow-visible`}
              >
                {page}
              </div>
            );
          })}
        </div>

        {valid.length > 1 && (
          <nav aria-label="Page navigation" className="flex shrink-0 items-center gap-2 border-t border-hair bg-white px-3 py-2 sm:hidden">
            <button type="button" className="btn-outline min-h-[44px] px-3 text-[15px]" onClick={() => goScreen(current - 1)} disabled={current === 0}>
              ← Back
            </button>
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
              {valid.length <= DOT_LIMIT ? (
                <div className="flex items-center gap-1.5">
                  {valid.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => goScreen(i)}
                      aria-label={`Go to page ${i + 1}`}
                      aria-current={i === current ? 'step' : undefined}
                      className="flex h-8 w-6 items-center justify-center"
                    >
                      <span className={`h-2 w-2 ${i === current ? 'bg-forest' : 'bg-hair'}`} />
                    </button>
                  ))}
                </div>
              ) : (
                // Same height as the row of dots: the nav must not change height with the screen count, or the room
                // left for content (and so the packing) would flip back and forth.
                <div className="flex h-8 w-full max-w-[160px] items-center" aria-hidden="true">
                  <div className="h-1.5 w-full bg-hair">
                    <div className="h-full bg-forest" style={{ width: `${((current + 1) / valid.length) * 100}%` }} />
                  </div>
                </div>
              )}
              <span className="truncate font-mono text-[12px] tracking-wider text-steel">
                {current + 1} / {valid.length}
                {titles?.[shown[0]] ? ` · ${titles[shown[0]]}` : ''}
              </span>
            </div>
            <button type="button" className="btn-primary min-h-[44px] px-3 text-[15px]" onClick={() => goScreen(current + 1)} disabled={current === last}>
              Next →
            </button>
          </nav>
        )}
      </div>
    </PagerGo.Provider>
  );
}
