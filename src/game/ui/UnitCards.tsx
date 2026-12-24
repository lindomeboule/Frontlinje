// The kinds of units as cards: attack, defence and hp at a glance, and pictures of what each is strong against.
import { hasUnit } from '../../world/eras';
import { eraNow } from '../era';
import { Heart, Lock, Shield, Swords, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { PLANES, ATTACK_PER_UNIT, DEFENSE_PER_UNIT, UNIT_HP } from '../../sim/balance';
import { STRONG_AGAINST } from '../../sim/power';
import { LAND_UNIT_TYPES, WARSHIPS, PLANE_TYPES, type PlaneType, type Recruit, type Resource, type UnitType } from '../../sim/types';
import { isPlane } from '../../sim/planes';
import { unitKeep } from '../../sim/upkeep';
import { goodsSprite, Sprite, unitSprite } from '../art/sprites';
import { STOCK_NAME, UNIT_NAME, UNIT_NOTE } from '../words';

/** the bars compare a unit with its own kind: troops with troops, warships with warships, planes with planes */
const most = (kinds: readonly UnitType[]) => ({ power: Math.max(...kinds.flatMap((t) => [ATTACK_PER_UNIT[t], DEFENSE_PER_UNIT[t]])), hp: Math.max(...kinds.map((t) => UNIT_HP[t])) });
const LAND = most(LAND_UNIT_TYPES), SEA = most(WARSHIPS);
const AIR = { power: Math.max(...PLANE_TYPES.flatMap((t) => [PLANES[t].attack, PLANES[t].defence])), hp: Math.max(...PLANE_TYPES.map((t) => PLANES[t].hp)) };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Value({ icon: Icon, label, value, of, color }: { icon: LucideIcon; label: string; value: number; of: number; color: string }) {
  return (
    <div className="min-w-0 flex-1" aria-label={`${label} ${value}`}>
      <div className="flex items-center gap-1 leading-none">
        <Icon className="h-4 w-4 shrink-0" style={{ color }} aria-hidden />
        <span className="text-[19px] font-bold">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/15"><div className="h-full rounded-full" style={{ width: `${(100 * value) / of}%`, background: color }} /></div>
      <div className="mt-0.5 text-[12px] leading-tight text-ink/70">{label}</div>
    </div>
  );
}

/** attack, defence and hp; nothing for what does not fight on land */
export function UnitValues({ unit }: { unit: Recruit }) {
  if (unit === 'drone' || unit === 'ship') return null;
  const plane = isPlane(unit), of = plane ? AIR : WARSHIPS.includes(unit) ? SEA : LAND;
  const [attack, defence, hp] = plane ? [PLANES[unit].attack, PLANES[unit].defence, PLANES[unit].hp] : [ATTACK_PER_UNIT[unit], DEFENSE_PER_UNIT[unit], UNIT_HP[unit]];
  return (
    <div className="flex gap-3">
      <Value icon={Swords} label="Attack" value={attack} of={of.power} color="#cf4f3f" />
      <Value icon={Shield} label="Defence" value={defence} of={of.power} color="#4f8dbb" />
      <Value icon={Heart} label="HP" value={hp} of={of.hp} color="#6f9440" />
    </div>
  );
}

/** the units it does more damage to, as pictures */
export function StrongAgainst({ unit }: { unit: Recruit }) {
  const foes: readonly Recruit[] = unit === 'fighter' ? ['scout', 'bomber', 'drone'] : unit === 'drone' || isPlane(unit) ? [] : STRONG_AGAINST[unit].filter((t) => hasUnit(eraNow(), t));
  if (!foes.length) return null;
  return (
    <div className="flex items-center gap-1 text-[13px] text-ink/75" role="img" aria-label={`Strong against ${foes.map((f) => UNIT_NAME[f]).join(', ')}`}>
      <span className="mr-0.5">Strong against</span>
      {foes.map((f) => <span key={f} title={cap(UNIT_NAME[f])} className="rounded-sm bg-ink/10 px-0.5"><Sprite name={unitSprite(f)} size={26} /></span>)}
    </div>
  );
}

const KEEP: readonly (Resource | 'money')[] = ['money', 'food', 'iron', 'coal', 'oil'];
/** what one unit takes of the stores every day */
export function DailyKeep({ unit }: { unit: UnitType | PlaneType }) {
  const keep = unitKeep(unit);
  return (
    <span className="flex items-center gap-1.5 text-[14px]" role="img" aria-label={`Every day: ${KEEP.filter((g) => keep[g]).map((g) => `${keep[g]} ${STOCK_NAME[g]}`).join(', ')}`}>
      <span className="text-[13px] text-ink/75">Every day</span>
      {KEEP.filter((g) => keep[g]).map((g) => <span key={g} className="flex items-center gap-0.5"><Sprite name={goodsSprite(g)} size={18} />{keep[g]}</span>)}
    </span>
  );
}

/** the three values on one line, for a short row on a phone */
export function UnitLine({ unit }: { unit: Recruit }) {
  if (unit === 'drone' || unit === 'ship') return null;
  const v = isPlane(unit) ? [PLANES[unit].attack, PLANES[unit].defence, PLANES[unit].hp] : [ATTACK_PER_UNIT[unit], DEFENSE_PER_UNIT[unit], UNIT_HP[unit]];
  return (
    <span className="flex items-center gap-2 text-[15px] font-bold leading-none" role="img" aria-label={`Attack ${v[0]}, defence ${v[1]}, HP ${v[2]}`}>
      {([[Swords, '#cf4f3f'], [Shield, '#4f8dbb'], [Heart, '#6f9440']] as const).map(([Icon, color], i) => <span key={color} className="flex items-center gap-0.5"><Icon className="h-3.5 w-3.5" style={{ color }} aria-hidden />{v[i]}</span>)}
    </span>
  );
}

export function UnitCard({ unit, locked, action, foot, free = false }: { unit: Recruit; /** costs nothing to keep in this game */ free?: boolean; /** what must be built first */ locked?: string; action?: ReactNode; foot?: ReactNode }) {
  return (
    <li className={`rounded-md border border-ink/20 bg-parchment-light/75 p-2.5 font-body ${locked ? 'opacity-80' : ''}`}>
      <div className="flex gap-3">
        <span className={`flex h-[76px] w-[68px] shrink-0 items-center justify-center rounded-sm bg-ink/[0.07] ${locked ? 'grayscale' : ''}`}><Sprite name={unitSprite(unit)} size={66} /></span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 leading-tight">
              <div className="text-[17px] font-bold">{cap(UNIT_NAME[unit])}</div>
              {UNIT_NOTE[unit] && <div className="copy text-[13px] text-ink/70">{UNIT_NOTE[unit]}</div>}
            </div>
            {action}
          </div>
          <UnitValues unit={unit} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <StrongAgainst unit={unit} />
        {foot}
      </div>
      {unit !== 'drone' && <div className="mt-1.5 border-t border-ink/10 pt-1.5">{free ? <span className="text-[13px] text-ink/75">Costs nothing to keep</span> : <DailyKeep unit={unit} />}</div>}
      {locked && <div className="mt-1.5 flex items-center gap-1.5 text-[14px] font-semibold text-bad"><Lock className="h-4 w-4" aria-hidden />{locked}</div>}
    </li>
  );
}
