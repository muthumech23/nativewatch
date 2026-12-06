import type { SpecimenId } from '../data/specimens';
import { getSpecimen } from '../data/specimens';

/** Real field photograph of a test specimen. `fill` covers its parent box; otherwise it fits the parent's size. */
export function SpecimenPhoto({ id, fill = true }: { id: SpecimenId; fill?: boolean }) {
  const s = getSpecimen(id);
  if (!s) return null;
  return <img src={s.photo} alt={`${s.commonName} (${s.scientificName})`} className={`${fill ? 'h-full w-full' : ''} object-cover`} loading="lazy" />;
}
