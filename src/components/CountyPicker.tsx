import { currentCounty, setCounty, useRegistry } from '../data/lakeCountyDatabase';

/** Choose which county's invasive list the app checks plants against. */
export function CountyPicker({ className = '' }: { className?: string }) {
  const reg = useRegistry();
  const active = reg.counties.filter((c) => c.active);
  const cur = currentCounty(reg);
  if (active.length < 2) return null;
  return (
    <div className={className}>
      <label className="label block" htmlFor="county">
        My county
      </label>
      <select
        id="county"
        className="field mt-1 w-full"
        value={cur.id}
        onChange={(e) => setCounty(e.target.value)}
      >
        {active.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}, {c.state}
          </option>
        ))}
      </select>
      {cur.listStatus === 'starter' && (
        <p className="mt-1 text-[13px] leading-snug text-steel">This county’s list is a starter list that is still being reviewed.</p>
      )}
    </div>
  );
}
