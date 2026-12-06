/**
 * "Powered by Pl@ntNet" credit, required by Pl@ntNet's non-profit plan.
 * TODO: swap in the official logo file from my.plantnet.org (check its usage terms) once downloaded:
 * put it in src/assets/ and render it inside the anchor in place of the text mark.
 */
export function PoweredByPlantNet({ className = '' }: { className?: string }) {
  return (
    <a
      href="https://plantnet.org"
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex min-h-[32px] items-center gap-1.5 whitespace-nowrap font-mono text-[12px] tracking-wider text-steel ${className}`}
    >
      <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-moss" />
      Powered by <strong className="font-bold text-forest">Pl@ntNet</strong>
    </a>
  );
}
