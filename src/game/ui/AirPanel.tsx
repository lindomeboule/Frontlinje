// Planes in the province panel: what stands on the airfield here, and what can be sent here from the airfields in reach.
import { inTime } from '../realTime';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { PLANE_TYPES, planeCount, planeSteps, PLANES, STEPS_PER_HOUR, type PlaneHp, type PlaneType, type ProvinceView } from '../../sim';
import { Sprite, unitSprite } from '../art/sprites';
import { InfoDot } from './InfoDot';
import { planesNamed } from '../words';

export type PlanePick = Partial<Record<PlaneType, number>>;
/** an own airfield that can send planes here, and how many of each kind that may go and reach it */
export interface AirBase {
  province: Pick<ProvinceView, 'id' | 'name' | 'center'>;
  ready: PlanePick;
}

/** The planes on a field: the player's own, with the patrol of the fighters, or those scouts have seen on another's. */
export function PlanesHere({ planes, patrol, onPatrol }: { planes: PlaneHp; patrol?: boolean; onPatrol?(on: boolean): void }) {
  return (
    <div className="space-y-2 rounded-sm border border-ink/20 bg-parchment-light/60 px-2 py-1.5 font-body">
      <ul className="flex flex-wrap items-center gap-x-3 text-[15px]" aria-label="Planes here">
        {PLANE_TYPES.filter((t) => planes[t]).map((t) => (
          <li key={t} className="flex items-center gap-1.5"><Sprite name={unitSprite(t)} size={36} /> {planesNamed(t, planeCount(planes, t))}</li>
        ))}
        <li><InfoDot about="planes" /></li>
      </ul>
      {onPatrol && !!planes.fighter && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[15px]">
          <input type="checkbox" className="h-5 w-5 accent-amber-600" checked={!!patrol} onChange={(e) => onPatrol(e.target.checked)} />
          <span className="leading-tight">Fighters on patrol<span className="block text-[13px] text-ink/70">Meet enemy planes and drones within {PLANES.fighter.km} km</span></span>
        </label>
      )}
      {onPatrol && <p className="copy text-[13px] text-ink/70">Click another province to send planes there.</p>}
    </div>
  );
}

/** One airfield: choose how many of each kind go. */
function Base({ base, target, own, onSend }: { base: AirBase; target: Pick<ProvinceView, 'center'>; own: boolean; onSend(planes: PlanePick): void }) {
  const [chosen, setChosen] = useState<PlanePick>({});
  const kinds = PLANE_TYPES.filter((t) => base.ready[t]);
  const going = kinds.filter((t) => chosen[t]);
  // some may have left since they were chosen
  const pick: PlanePick = Object.fromEntries(going.map((t) => [t, Math.min(chosen[t]!, base.ready[t]!)]));
  const hours = planeSteps(base.province, target, going.length ? going : kinds) / STEPS_PER_HOUR;
  const step = 'flex h-11 w-11 items-center justify-center rounded-sm border border-ink/30 hover:bg-ink/10 disabled:opacity-35';
  return (
    <li className="space-y-1 px-2 py-2">
      <div className="flex justify-between text-[14px]"><span className="font-semibold">From {base.province.name}</span><span className="text-ink/70">arrives in {inTime(hours)}</span></div>
      {kinds.map((t) => (
        <div key={t} className="flex items-center gap-2">
          <Sprite name={unitSprite(t)} size={36} />
          <span className="min-w-0 flex-1 text-[15px] leading-tight">{planesNamed(t, base.ready[t]!)}</span>
          <button type="button" className={step} aria-label={`Fewer: ${planesNamed(t, 1)}`} disabled={!pick[t]} onClick={() => setChosen({ ...pick, [t]: pick[t]! - 1 })}><Minus className="h-4 w-4" aria-hidden /></button>
          <output className="w-6 text-center text-[17px] font-bold">{pick[t] ?? 0}</output>
          <button type="button" className={step} aria-label={`More: ${planesNamed(t, 1)}`} disabled={(pick[t] ?? 0) >= base.ready[t]!} onClick={() => setChosen({ ...pick, [t]: (pick[t] ?? 0) + 1 })}><Plus className="h-4 w-4" aria-hidden /></button>
        </div>
      ))}
      <button
        type="button"
        disabled={!going.length}
        onClick={() => {
          setChosen({});
          onSend(pick);
        }}
        className="seal min-h-11 w-full rounded-sm px-3 font-display text-[15px] font-semibold tracking-wide text-amber-50 disabled:opacity-50"
      >
        {own ? 'Move planes here' : 'Send planes here'}
      </button>
    </li>
  );
}

export function SendPlanes({ bases, target, own, onSend }: { bases: AirBase[]; target: Pick<ProvinceView, 'center'>; own: boolean; onSend(from: number, planes: PlanePick): void }) {
  if (!bases.length) return null;
  return (
    <ul aria-label="Planes in reach" className="divide-y divide-ink/15 rounded-sm border border-ink/20 bg-parchment-light/60 font-body">
      {bases.map((b) => <Base key={b.province.id} base={b} target={target} own={own} onSend={(planes) => onSend(b.province.id, planes)} />)}
    </ul>
  );
}
