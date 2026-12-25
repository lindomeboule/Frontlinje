import { useState } from 'react';
import type { ArmyId, NationView } from '../../sim';
import { idleArmies } from '../toDo';
import { ARMY_STATUS, armyRows } from './shell';
import { unitsText } from '../words';

/** the rows shown before the rest is asked for */
const SHOWN = 4;

/** The player's armies, one 44 px row each, those waiting for orders first: units, where it stands and what it is doing. */
export function ArmyList({ view, onPick }: { view: NationView; onPick(id: ArmyId): void }) {
  const [all, setAll] = useState(false);
  const idle = new Set(idleArmies(view));
  const rows = armyRows(view).sort((a, b) => Number(idle.has(b.id)) - Number(idle.has(a.id)));
  if (!rows.length) return <p className="py-2 font-body text-[15px] italic text-ink/75">You have no armies.</p>;
  return (
    <>
    <ul className="divide-y divide-ink/15">
      {(all ? rows : rows.slice(0, SHOWN)).map((r) => (
        <li key={r.id}>
          <button type="button" onClick={() => onPick(r.id)} className="flex min-h-11 w-full items-center gap-3 py-1 text-left font-body text-[15px] hover:bg-ink/5">
            <span className="h-4 w-5 shrink-0 border border-black/60" style={{ background: r.color }} aria-hidden />
            <span className="shrink-0 font-semibold">{r.name ? `${r.name} · ${r.units}` : unitsText(r.units)}</span>
            <span className="min-w-0 flex-1 truncate text-ink/80">{r.goal ? `→ ${r.goal}` : r.place}</span>
            <span className={`shrink-0 italic ${r.status === ARMY_STATUS.battle ? 'text-bad' : 'text-ink/70'}`}>{r.eta ? `${r.status} · ${r.eta}` : r.status}</span>
          </button>
        </li>
      ))}
    </ul>
    {rows.length > SHOWN && <button type="button" onClick={() => setAll((a) => !a)} className="h-9 font-body text-[15px] font-semibold underline underline-offset-2">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </>
  );
}
