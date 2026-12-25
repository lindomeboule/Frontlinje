// Two lists of the player's own: what waits (provinces that build nothing, the armies, what is under way), and every province with what it makes.
import { inTime, rate, rateUnit } from '../realTime';
import { ChevronRight, ListChecks, ListPlus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { buildCost, MORALE_CAP, type ArmyId, type Building, type NationView, type Order, type ProvinceId } from '../../sim';
import { buildingSprite, Sprite, unitSprite } from '../art/sprites';
import { ArmyList } from '../mobile/ArmyList';
import { missingFor } from '../costText';
import { GoodsCost } from './panelArt';
import { allNext, idleArmies, idleProvinces, moraleTrend, provincesByGood, readyCount, underWay, type Work } from '../toDo';
import { buildingName, STOCK_NAME, UNIT_NAME } from '../words';
import { InfoDot } from './InfoDot';
import { Section } from './parts';
import { Production } from './Production';

export const TO_DO = 'To do';
/** the rows shown before the rest is asked for */
const ROWS = 6;
const row = 'flex min-h-9 w-full items-center gap-2.5 py-0.5 text-left font-body text-[15px] hover:bg-ink/5';
const none = 'font-body text-[15px] italic text-ink/75';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Rows({ children }: { children: ReactNode[] }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="divide-y divide-ink/15">{all ? children : children.slice(0, ROWS)}</ul>
      {children.length > ROWS && <button type="button" onClick={() => setAll((a) => !a)} className="h-9 font-body text-[15px] font-semibold underline underline-offset-2">{all ? 'Show fewer' : `Show all ${children.length}`}</button>}
    </>
  );
}

interface ListProps { view: NationView; order(o: Order): void; onProvince(id: ProvinceId, to: 'build' | 'recruit'): void; onArmy(id: ArmyId): void }
type List = 'toDo' | 'plan' | 'provinces';
/** the list looked at last: it is still there when a province opened from it is closed */
let last: List = 'toDo';

const workName = (view: NationView, w: Work): string => `${cap(w.building ? buildingName(w.building, view.provinces[w.id].resource) : UNIT_NAME[w.unit!])}${w.level > 1 ? `, level ${w.level}` : ''}`;

export function ToDoBody(p: ListProps) {
  const [list, setList] = useState<List>(last);
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Lists" className="mt-1 flex overflow-hidden rounded-sm border border-ink/35 font-display text-[15px] font-semibold max-[379px]:text-[13px]">
        {([['toDo', TO_DO], ['plan', 'Production'], ['provinces', 'Provinces']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={list === id} onClick={() => setList((last = id))} className={`h-9 flex-1 ${list === id ? 'chosen' : 'hover:bg-ink/10'}`}>{label}</button>
        ))}
      </div>
      {list === 'toDo' ? <Waiting {...p} /> : list === 'plan' ? <Production view={p.view} order={p.order} onProvince={p.onProvince} /> : <Provinces {...p} />}
    </div>
  );
}

/** Every province under the good it makes: how much a day, its morale, and what is being built or recruited there. */
export function Provinces({ view, onProvince }: ListProps) {
  const groups = provincesByGood(view), none = groups.filter((g) => !g.provinces.length), trend = moraleTrend(view);
  const held = trend.wars > 0 ? `−${trend.wars} for your wars` : null;
  return (
    <div className="space-y-3 font-body">
      <p className="text-[15px] text-ink/80">Sorted by what they make<InfoDot about="production" /></p>
      {trend.lost > 0 ? <p className="copy text-[15px] font-semibold text-bad">Goods or pay are missing: morale falls by {trend.lost} a day in every province.</p>
        : held && <p className="copy text-[15px] text-ink/75">Morale can rise to {Math.max(0, MORALE_CAP - trend.wars)}% at most: {held}. A hospital raises it.</p>}
      {groups.filter((g) => g.provinces.length).map((g) => (
        <section key={g.good}>
          <h3 className="flex items-center gap-2 border-b border-ink/25 pb-1">
            <Sprite name={g.good} size={26} />
            <span className="flex-1 font-display text-[16px] font-semibold">{cap(STOCK_NAME[g.good])}</span>
            <span className="text-[16px] font-bold">{rate(g.perDay)}{rateUnit()}</span>
          </h3>
          <ul className="divide-y divide-ink/15">
            {g.provinces.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onProvince(p.id, 'build')} className={row}>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className={`block truncate text-[14px] ${p.work.length ? 'text-ink/75' : 'italic text-ink/70'}`}>{p.work.map((w) => `${workName(view, w)}, ${inTime(w.hours)}`).join(' · ') || 'Nothing under way'}</span>
                  </span>
                  <span className="shrink-0 text-right leading-tight">
                    <span className="block font-bold">{p.extra > 0 && <span className="mr-1.5 rounded-sm bg-[#4b5a22] px-1 text-[13px] font-semibold text-amber-50">+{p.extra}%</span>}+{rate(p.perDay)}</span>
                    <span className={`block text-[13px] ${p.morale < 35 ? 'font-semibold text-bad' : 'text-ink/70'}`}>{p.morale}% morale</span>
                    {p.towards !== p.morale && <span className={`block text-[13px] font-semibold ${p.towards > p.morale ? 'text-good' : 'text-bad'}`}>{p.towards > p.morale ? 'rises' : 'falls'} to {p.towards}%</span>}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink/60" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {none.length > 0 && <p className="text-[15px] italic text-ink/75">No province of yours makes {none.map((g) => STOCK_NAME[g.good]).join(', ').replace(/, ([^,]+)$/, ' or $1')}.</p>}
    </div>
  );
}

/** one press puts what is worth building there on the production list */
function Next({ view, order, province, building, level }: { view: NationView; order(o: Order): void; province: ProvinceId; building: Building; level: number }) {
  const p = view.provinces[province], name = `${cap(buildingName(building, p.resource))}${level > 1 ? ` ${level}` : ''}`;
  return (
    <button type="button" onClick={() => order({ type: 'plan', nation: view.me, province, building })} aria-label={`Put on the production list: ${name}, ${p.name}`} title="Put it on the production list" className="seal-green flex min-h-8 w-[112px] shrink-0 items-center gap-1.5 rounded-sm px-2 text-left font-body text-[13px] font-semibold leading-tight text-amber-50">
      <Sprite name={buildingSprite(building, false, p.resource)} size={22} /> <span>+ {name}</span>
    </button>
  );
}

/** what the building beside it costs; what the stores are short of is red */
function PriceOf({ view, building, level }: { view: NationView; building: Building; level: number }) {
  const cost = buildCost(building, level);
  return <span className="block text-[14px] text-ink/80"><GoodsCost cost={cost} lacking={missingFor(cost, view.stock).map((m) => m.good)} size={15} /></span>;
}

function Waiting({ view, order, onProvince, onArmy }: ListProps) {
  const idle = idleProvinces(view), still = idleArmies(view).length, work = underWay(view), all = allNext(view);
  return (
    <div className="space-y-3.5">
      <Section title={idle.length ? `Building nothing (${idle.length})` : 'Provinces'} info="toDo">
        {all.length > 1 && (
          <button type="button" onClick={() => all.forEach((n) => order({ type: 'plan', nation: view.me, ...n }))} className="seal-green mb-1 flex min-h-10 w-full items-center justify-center gap-2 rounded-sm px-3 font-body text-[15px] font-semibold text-amber-50">
            <ListPlus className="h-4 w-4" aria-hidden /> Put {all.length === idle.length ? `all ${all.length}` : `the first ${all.length}`} on the production list
          </button>
        )}
        {idle.length ? (
          <Rows>
            {idle.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <button type="button" onClick={() => onProvince(p.id, 'build')} className={row}>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate font-semibold">{p.name}</span>
                    {p.next && <PriceOf view={view} {...p.next} />}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink/60" aria-hidden />
                </button>
                {p.next && <Next view={view} order={order} province={p.id} {...p.next} />}
              </li>
            ))}
          </Rows>
        ) : <p className={none}>Every province of yours is at work, on the production list or fully built.</p>}
      </Section>
      <Section title={still ? `Armies (${still} standing still)` : 'Armies'}>
        <ArmyList view={view} onPick={onArmy} />
      </Section>
      {work.length > 0 && (
        <Section title="Under way">
          <Rows>
            {work.map((w) => (
              <li key={`${w.kind}${w.id}`}>
                <button type="button" onClick={() => onProvince(w.id, w.kind)} className={row}>
                  <Sprite name={w.building ? buildingSprite(w.building, true, view.provinces[w.id].resource) : unitSprite(w.unit!)} size={30} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate font-semibold">{workName(view, w)}</span>
                    <span className="block truncate text-[14px] text-ink/75">{w.name}</span>
                  </span>
                  <span className="shrink-0 text-[14px] text-ink/75">{inTime(w.hours)} left</span>
                </button>
              </li>
            ))}
          </Rows>
        </Section>
      )}
    </div>
  );
}

/** the number on the button and on the phone's tab */
export function ReadyBadge({ n, className }: { n: number; className: string }) {
  if (!n) return null;
  return <span aria-hidden className={`absolute flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 font-body text-[12px] font-bold leading-none text-wood-dark ${className}`}>{n > 9 ? '9+' : n}</span>;
}

export function ToDoButton({ view, open, onClick }: { view: NationView; open: boolean; onClick(): void }) {
  const n = readyCount(view), label = n ? `${TO_DO}: ${n} ${n === 1 ? 'province' : 'provinces'} can build now` : `${TO_DO}, and your provinces`;
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={open} className={`relative flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light ${open ? 'text-amber-400' : 'text-amber-100/90'}`}>
      <ListChecks className="h-5 w-5" aria-hidden /><span className="bar-name" aria-hidden>{TO_DO}</span>
      <ReadyBadge n={n} className="bar-badge right-0 top-0.5" />
    </button>
  );
}

/** The list in its desktop frame. */
export function ToDoPanel({ onClose, ...body }: Parameters<typeof ToDoBody>[0] & { onClose(): void }) {
  return (
    <aside aria-label={TO_DO} className="sized absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] flex-col p-2 sm:p-3">
      <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
          <header className="flex items-center gap-3 border-b border-ink/20 px-4 py-3">
            <h2 className="min-w-0 flex-1 font-display text-[26px] font-bold leading-[1.05] tracking-wide">Your country</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3"><ToDoBody {...body} /></div>
        </div>
      </div>
    </aside>
  );
}
