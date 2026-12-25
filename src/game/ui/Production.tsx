// The country's production list: what is to be built and recruited, the first most of all. A line is dragged by its handle, sent to the
// top, or struck; new ones are added here or from a province.
import { ArrowUpToLine, GripVertical, Plus, Repeat, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as Pointer } from 'react';
import {
  BUILDINGS, buildCost, canRecruit, levelAhead, MAX_LEVEL, opensOn, PLANE_TYPES, queuePlaces, RECRUIT_TYPES, recruitCost, SEA_UNIT_TYPES, waitingIn,
  type Building, type NationView, type Order, type ProvinceId, type ProvinceView, type Recruit,
} from '../../sim';
import { buildingSprite, Sprite, unitSprite } from '../art/sprites';
import { dropPlace, movedTo, planRows } from '../plan';
import { eraOf } from '../../world/scenarios';
import { hasBuilding, hasUnit } from '../../world/eras';
import { BUILDING_NAME, buildingName, UNIT_NAME } from '../words';
import { InfoDot } from './InfoDot';
import { GoodsCost } from './panelArt';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const icon = 'flex h-11 w-9 shrink-0 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700';
const select = 'h-9 w-full min-w-0 rounded-sm border border-ink/30 bg-parchment-light px-2 text-[16px]';

interface Props { view: NationView; order(o: Order): void; onProvince(id: ProvinceId, to: 'build' | 'recruit'): void }
interface Drag { id: number; from: number; to: number; y0: number; dy: number; tops: number[]; heights: number[] }

export function Production({ view, order, onProvince }: Props) {
  const server = planRows(view), signature = server.map((r) => r.id).join();
  // the order just asked for shows at once, until the game answers with its own
  const [asked, setAsked] = useState<number[] | null>(null);
  useEffect(() => setAsked(null), [signature]);
  const rows = asked ? asked.flatMap((id) => server.find((r) => r.id === id) ?? []) : server;
  const [drag, setDrag] = useState<Drag | null>(null);
  const list = useRef<HTMLOListElement>(null);

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= rows.length) return;
    setAsked(movedTo(rows, from, to).map((r) => r.id));
    order({ type: 'planChange', nation: view.me, id: rows[from].id, to });
  };
  const grab = (e: Pointer<HTMLButtonElement>, from: number) => {
    if (e.button !== 0 || !list.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const boxes = [...list.current.children].map((c) => c.getBoundingClientRect());
    setDrag({ id: rows[from].id, from, to: from, y0: e.clientY, dy: 0, tops: boxes.map((b) => b.top), heights: boxes.map((b) => b.height) });
  };
  const pull = (e: Pointer) => drag && setDrag({ ...drag, dy: e.clientY - drag.y0, to: dropPlace(drag.tops, drag.heights, drag.from, e.clientY - drag.y0) });
  const drop = () => {
    // the list may have changed under the finger: a line that has started is no longer there to move
    if (drag && rows[drag.from]?.id === drag.id) move(drag.from, drag.to);
    setDrag(null);
  };
  const keys = (e: KeyboardEvent, i: number) => {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : null;
    if (to === null) return;
    e.preventDefault();
    move(i, to);
  };
  /** how far a line stands from its place while another is dragged past it */
  const shift = (i: number): number => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= drag.to) return -drag.heights[drag.from];
    if (i < drag.from && i >= drag.to) return drag.heights[drag.from];
    return 0;
  };

  return (
    <div className="space-y-3 font-body">
      <p className="copy text-[15px] text-ink/80">The top of the list gets your goods first. Drag to change the order.<InfoDot about="plan" /></p>
      {rows.length === 0 ? (
        <p className="copy text-[15px] italic text-ink/75">The list is empty. Add what you want built or recruited, and it starts by itself when it can be paid for.</p>
      ) : (
        <ol ref={list} aria-label="Production list" className="select-none rounded-sm border border-ink/20 bg-parchment-light/60">
          {rows.map((r, i) => (
            <li
              key={r.id}
              style={{ transform: `translateY(${shift(i)}px)` }}
              className={`flex items-center border-b border-ink/10 last:border-b-0 ${drag?.id === r.id ? 'relative z-10 bg-parchment-light shadow-lg ring-1 ring-amber-600' : drag ? 'transition-transform duration-150' : ''}`}
            >
              <button
                type="button"
                onPointerDown={(e) => grab(e, i)}
                onPointerMove={pull}
                onPointerUp={drop}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => keys(e, i)}
                aria-label={`Move ${r.name}, ${r.place}: number ${i + 1} of ${rows.length}. Arrow keys move it.`}
                title="Drag to move"
                className={`${icon} ${drag ? 'cursor-grabbing' : 'cursor-grab'} text-ink/60`}
                style={{ touchAction: 'none' }}
              >
                <GripVertical className="h-5 w-5" aria-hidden />
              </button>
              <button type="button" onClick={() => onProvince(r.province, r.building ? 'build' : 'recruit')} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 py-1 text-left">
                <Sprite name={r.building ? buildingSprite(r.building, false, view.provinces[r.province].resource) : unitSprite(r.unit!)} size={28} />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[16px] font-semibold">{r.name}<span className="font-normal text-ink/70"> · {r.place}</span></span>
                  <span className={`block text-[14px] ${r.lacks ? 'text-bad' : 'text-ink/75'}`}>{r.again && 'Over and over · '}{r.note}</span>
                </span>
              </button>
              {r.unit && (
                <button type="button" aria-pressed={r.again} onClick={() => order({ type: 'planRepeat', nation: view.me, id: r.id, on: !r.again })} aria-label={`Recruit over and over: ${r.name}, ${r.place}`} title={r.again ? 'Recruited over and over. Press to have it once.' : 'Recruit it over and over'} className={`${icon} ${r.again ? 'bg-[#4b5a22] text-amber-50 hover:bg-[#4b5a22]' : ''}`}>
                  <Repeat className="h-4 w-4" aria-hidden />
                </button>
              )}
              {i > 0 && <button type="button" onClick={() => move(i, 0)} aria-label={`To the top: ${r.name}, ${r.place}`} title="To the top" className={icon}><ArrowUpToLine className="h-4 w-4" aria-hidden /></button>}
              <button type="button" onClick={() => order({ type: 'planChange', nation: view.me, id: r.id, to: null })} aria-label={`Take off the list: ${r.name}, ${r.place}`} title="Take off the list" className={icon}><X className="h-4 w-4" aria-hidden /></button>
            </li>
          ))}
        </ol>
      )}
      <Add view={view} order={order} />
    </div>
  );
}

/** what a province can have put on the list today */
export function plannable(view: NationView, p: ProvinceView): { buildings: { b: Building; level: number }[]; units: Recruit[] } {
  const sails = p.terrain === 'coast' && (p.sails?.length ?? 0) > 0, places = queuePlaces({ perks: view.perks }), era = eraOf(view.map);
  return {
    buildings: waitingIn(p, view.plan, 'build') >= places ? [] : BUILDINGS.map((b) => ({ b, level: levelAhead(p, view.plan, b) + 1 })).filter(({ b, level }) => level <= MAX_LEVEL && hasBuilding(era, b) && (b !== 'harbour' || sails) && opensOn(view, level) === null),
    units: waitingIn(p, view.plan, 'recruit') >= places ? [] : ([...RECRUIT_TYPES, 'drone', ...PLANE_TYPES] as Recruit[]).filter((u) => hasUnit(era, u) && canRecruit(p, u) && (sails || !(SEA_UNIT_TYPES as Recruit[]).includes(u))),
  };
}

function Add({ view, order }: Pick<Props, 'view' | 'order'>) {
  const [open, setOpen] = useState(false), [place, setPlace] = useState<number | null>(null), [what, setWhat] = useState('');
  const capital = view.nations[view.me]?.capital;
  const mine = view.provinces.filter((p) => p.owner === view.me).sort((a, b) => Number(b.id === capital) - Number(a.id === capital) || a.name.localeCompare(b.name, 'en'));
  const p = mine.find((q) => q.id === place) ?? mine[0];
  if (!p) return null;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="flex min-h-9 w-full items-center justify-center gap-2 rounded-sm border border-ink/40 text-[16px] font-semibold hover:bg-ink/10"><Plus className="h-4 w-4" aria-hidden /> Add to the list</button>;
  const can = plannable(view, p), building = can.buildings.find(({ b }) => b === what), unit = can.units.find((u) => u === what);
  const cost = building ? buildCost(building.b, building.level) : unit ? recruitCost(unit) : null;
  const name = ({ b, level }: { b: Building; level: number }) => `${cap(buildingName(b, p.resource))}${level > 1 ? `, level ${level}` : ''}`;
  return (
    <div className="space-y-2 rounded-sm border border-ink/20 bg-parchment-light/60 p-2.5">
      <label className="block text-[15px] font-semibold">Where
        <select value={p.id} onChange={(e) => setPlace(Number(e.target.value))} className={select}>{mine.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>
      </label>
      <label className="block text-[15px] font-semibold">What
        <select value={cost ? what : ''} onChange={(e) => setWhat(e.target.value)} className={select}>
          <option value="">Choose…</option>
          {can.units.length > 0 && <optgroup label="Recruit">{can.units.map((u) => <option key={u} value={u}>{cap(UNIT_NAME[u])}</option>)}</optgroup>}
          {can.buildings.length > 0 && <optgroup label="Build">{can.buildings.map((x) => <option key={x.b} value={x.b}>{name(x)}</option>)}</optgroup>}
        </select>
      </label>
      {!can.units.length && !can.buildings.length && <p className="copy text-[14px] italic text-ink/75">Nothing more can wait in {p.name} just now.</p>}
      {can.buildings.length > 0 && !can.units.length && !waitingIn(p, view.plan, 'recruit') && <p className="copy text-[14px] italic text-ink/75">To recruit here, build {/^[aeiou]/.test(BUILDING_NAME.barracks) ? 'an' : 'a'} {BUILDING_NAME.barracks} first.</p>}
      {cost && <div className="text-[15px]"><GoodsCost cost={cost} lacking={[]} size={18} /></div>}
      <div className="flex gap-2">
        <button type="button" disabled={!cost} onClick={() => order({ type: 'plan', nation: view.me, province: p.id, ...(building ? { building: building.b } : { unit: unit! }) })} className="seal-green min-h-9 flex-1 rounded-sm text-[16px] font-semibold text-amber-50 disabled:opacity-50">Add</button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-9 flex-1 rounded-sm border border-ink/40 text-[16px] font-semibold hover:bg-ink/10">Done</button>
      </div>
    </div>
  );
}
