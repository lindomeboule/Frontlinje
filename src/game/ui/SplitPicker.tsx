// Which units go to the new army when one is split: minus and plus for every kind, with half of it as a shortcut.
import { Minus, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { useRoom } from '../mobile/room';
import { LAND_UNIT_TYPES, noUnits, UNIT_TYPES, WARSHIPS, type UnitType } from '../../sim';
import { ATTACK_PER_UNIT, DEFENSE_PER_UNIT } from '../../sim/balance';
import { armyDefence, armyPower } from '../../sim/power';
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

/**
 * The half of an army that attacks best, or defends best, while the units left behind are the best for the other task:
 * the kinds are taken in the order of how much better they are at the one than at the other. Ships stay in port, but a fleet without troops shares out its warships.
 */
export function bestHalf(all: UnitPick, task: 'attack' | 'defence'): UnitPick {
  const sign = task === 'attack' ? 1 : -1, lead = (t: UnitType) => sign * (ATTACK_PER_UNIT[t] - DEFENSE_PER_UNIT[t]);
  const own = task === 'attack' ? ATTACK_PER_UNIT : DEFENSE_PER_UNIT;
  const kinds = (LAND_UNIT_TYPES.some((t) => all[t]) ? LAND_UNIT_TYPES : WARSHIPS).filter((t) => all[t]).sort((a, b) => lead(b) - lead(a) || own[b] - own[a]);
  let left = Math.floor(kinds.reduce((n, t) => n + all[t]!, 0) / 2);
  const out: UnitPick = {};
  for (const t of kinds) left -= out[t] = Math.min(left, all[t]!);
  return out;
}

/** attack and defence of one of the two armies, as bars against what the whole army is worth */
function Worth({ name, units, most }: { name: string; units: Record<UnitType, number>; most: number }) {
  const rows = [['Attack', armyPower(units), '#d2583f'], ['Defence', armyDefence(units), '#6fa3c4']] as const;
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-0.5 font-display text-[13px] font-semibold text-amber-200">{name} · {total(units)}</div>
      {rows.map(([label, value, color]) => (
        <div key={label} className="mb-1">
          <div className="flex justify-between text-[13px] leading-tight text-amber-50/85"><span>{label}</span><span className="font-semibold">{value}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-black/40">
            <div className="h-full rounded-full transition-[width] duration-200 ease-out" style={{ width: `${(100 * value) / Math.max(1, most)}%`, background: color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SplitPicker({ units, onSplit, onCancel }: { units: Record<UnitType, number>; onSplit(pick: UnitPick): void; onCancel(): void }) {
  const [chosen, setChosen] = useState<UnitPick>({}), box = useRef<HTMLDivElement>(null);
  useRoom(true, box);
  // the army may have lost units since they were chosen
  const pick: UnitPick = Object.fromEntries(UNIT_TYPES.filter((t) => units[t] > 0).map((t) => [t, Math.min(chosen[t] ?? 0, units[t])]));
  const n = total(pick), all = total(units);
  const leaving = { ...noUnits(), ...pick }, staying = noUnits();
  for (const t of UNIT_TYPES) staying[t] = units[t] - leaving[t];
  const most = Math.max(armyPower(units), armyDefence(units));
  const presets: [string, () => UnitPick][] = [['Best attack', () => bestHalf(units, 'attack')], ['Best defence', () => bestHalf(units, 'defence')], ['Half', () => halfOf(units)]];
  const step = 'flex h-11 w-11 items-center justify-center rounded-sm border border-amber-500/40 hover:bg-wood-light disabled:opacity-35';
  const btn = 'flex h-11 items-center justify-center rounded-sm border border-amber-500/40 px-3 font-display text-[13px] font-semibold tracking-wide text-amber-50 hover:bg-wood-light disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <div ref={box} className="rounded-sm bg-black/25 p-2" role="group" aria-label="Choose units for the new army">
      <p className="copy mb-1 text-[14px] text-amber-50/85">Choose units for the new army.</p>
      <div className="mb-1 grid grid-cols-3 gap-1.5">
        {presets.map(([label, make]) => (
          <button key={label} type="button" className={`${btn} !px-1 leading-tight`} onClick={() => setChosen(make())}>{label}</button>
        ))}
      </div>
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
      <div className="mt-1 flex gap-4">
        <Worth name="New army" units={leaving} most={most} />
        <Worth name="Stays" units={staying} most={most} />
      </div>
      <div className="mt-1 flex gap-2">
        <button type="button" className={`${btn} flex-1 whitespace-nowrap bg-amber-500/25`} disabled={n < 1 || n >= all} onClick={() => onSplit(pick)}>
          {n >= all ? 'Leave at least 1' : n ? `Split off ${unitsText(n)}` : 'Split off'}
        </button>
        <button type="button" className={btn} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
