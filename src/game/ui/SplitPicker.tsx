// Which units go to the new army when one is split: minus and plus for every kind, with half of it as a shortcut.
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { UNIT_TYPES, type UnitType } from '../../sim';
import { Sprite, unitSprite } from '../art/sprites';
import { unitNamed, unitsText } from '../words';

export type UnitPick = Partial<Record<UnitType, number>>;

const total = (p: UnitPick): number => UNIT_TYPES.reduce((n, t) => n + (p[t] ?? 0), 0);

/** half of the army: half of every kind, odd ones shared out so that the halves differ by one unit at most */
export function halfOf(all: UnitPick): UnitPick {
  const out: UnitPick = {};
  let odd = false;
  for (const t of UNIT_TYPES) {
    const n = all[t] ?? 0;
    if (!n) continue;
    out[t] = Math.floor(n / 2) + (n % 2 && odd ? 1 : 0);
    if (n % 2) odd = !odd;
  }
  return out;
}

export function SplitPicker({ units, onSplit, onCancel }: { units: Record<UnitType, number>; onSplit(pick: UnitPick): void; onCancel(): void }) {
  const [chosen, setChosen] = useState<UnitPick>({});
  // the army may have lost units since they were chosen
  const pick: UnitPick = Object.fromEntries(UNIT_TYPES.filter((t) => units[t] > 0).map((t) => [t, Math.min(chosen[t] ?? 0, units[t])]));
  const n = total(pick), all = total(units);
  const step = 'flex h-11 w-11 items-center justify-center rounded-sm border border-amber-500/40 hover:bg-wood-light disabled:opacity-35';
  const btn = 'flex h-11 items-center justify-center rounded-sm border border-amber-500/40 px-3 font-display text-[13px] font-semibold tracking-wide text-amber-50 hover:bg-wood-light disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <div className="rounded-sm bg-black/25 p-2" role="group" aria-label="Choose units for the new army">
      <p className="copy mb-1 text-[14px] text-amber-50/85">Choose units for the new army.</p>
      <ul>
        {UNIT_TYPES.filter((t) => units[t] > 0).map((t) => {
          const name = unitNamed(t, 1);
          return (
            <li key={t} className="flex items-center gap-2 py-0.5">
              <Sprite name={unitSprite(t)} size={36} />
              <span className="min-w-0 flex-1 text-[15px] leading-tight">{unitNamed(t, units[t])}</span>
              <button type="button" className={step} aria-label={`Fewer: ${name}`} disabled={!pick[t]} onClick={() => setChosen({ ...pick, [t]: pick[t]! - 1 })}>
                <Minus className="h-4 w-4" aria-hidden />
              </button>
              <output className="w-6 text-center font-display text-[17px] font-semibold text-amber-200">{pick[t]}</output>
              <button type="button" className={step} aria-label={`More: ${name}`} disabled={pick[t] === units[t]} onClick={() => setChosen({ ...pick, [t]: pick[t]! + 1 })}>
                <Plus className="h-4 w-4" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={`${btn} flex-1 whitespace-nowrap bg-amber-500/25`} disabled={n < 1 || n >= all} onClick={() => onSplit(pick)}>
          {n >= all ? 'Leave at least 1' : n ? `Split off ${unitsText(n)}` : 'Split off'}
        </button>
        <button type="button" className={btn} onClick={() => setChosen(halfOf(units))}>Half</button>
        <button type="button" className={btn} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
