/** A single leaf sprig in line-and-fill, drawn in currentColor so it follows the theme. */
function Sprig({ className = '', flip = false }: { className?: string; flip?: boolean }) {
  return (
    <svg viewBox="0 0 120 240" className={className} style={{ transform: flip ? 'scaleX(-1)' : undefined }} aria-hidden="true">
      <path d="M60 236 C 56 180, 66 120, 58 36" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      <g fill="currentColor">
        <path d="M60 200 C 36 196, 18 178, 14 158 C 36 160, 54 172, 60 200 Z" />
        <path d="M60 160 C 84 156, 102 138, 106 118 C 84 120, 66 132, 60 160 Z" />
        <path d="M61 120 C 38 116, 22 98, 20 78 C 42 80, 58 92, 61 120 Z" />
        <path d="M60 84 C 82 80, 96 64, 98 46 C 78 48, 64 60, 60 84 Z" />
        <path d="M58 56 C 42 50, 34 38, 34 24 C 50 28, 58 38, 58 56 Z" />
      </g>
    </svg>
  );
}

/** Where each sprig sits: position classes, size, rotation, and whether it is mirrored. */
const SPRIGS: { pos: string; size: string; rot: string; flip?: boolean }[] = [
  { pos: '-bottom-10 -right-8', size: 'h-64', rot: '-rotate-12' },
  { pos: '-left-10 top-16', size: 'h-44', rot: 'rotate-[70deg]', flip: true },
  { pos: '-right-6 top-28', size: 'h-40', rot: 'rotate-[40deg]' },
  { pos: '-left-6 bottom-40', size: 'h-52', rot: '-rotate-[20deg]', flip: true },
  { pos: 'right-16 top-[38%]', size: 'h-28', rot: 'rotate-[100deg]' },
  { pos: '-top-8 left-1/3', size: 'h-36', rot: 'rotate-[160deg]', flip: true },
  { pos: 'bottom-16 left-1/2', size: 'h-32', rot: 'rotate-[15deg]' },
  { pos: 'top-[55%] -left-4', size: 'h-24', rot: 'rotate-[120deg]' },
  { pos: 'top-10 right-10', size: 'h-20', rot: '-rotate-[30deg]', flip: true },
  { pos: 'bottom-[30%] -right-10', size: 'h-56', rot: 'rotate-[200deg]' },
  { pos: 'top-[18%] left-[28%]', size: 'h-16', rot: 'rotate-[60deg]' },
  { pos: '-bottom-6 left-6', size: 'h-40', rot: 'rotate-[-75deg]', flip: true },
  { pos: 'top-[72%] right-[30%]', size: 'h-20', rot: 'rotate-[135deg]' },
  { pos: '-top-10 -right-6', size: 'h-48', rot: 'rotate-[25deg]', flip: true },
];

/**
 * Faint decorative sprigs spread across the app frame. Sits behind all content,
 * is non-interactive and hidden from assistive tech.
 */
export function PlantBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden text-forest opacity-[0.16]">
      {SPRIGS.map((sp, i) => (
        <Sprig key={i} flip={sp.flip} className={`absolute ${sp.pos} ${sp.size} w-auto ${sp.rot}`} />
      ))}
    </div>
  );
}
