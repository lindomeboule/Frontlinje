// What waits for the player, in one place: provinces that build nothing, the armies, and what is being made.
import { ChevronRight, ListChecks, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ArmyId, NationView, ProvinceId } from '../../sim';
import { buildingSprite, Sprite, unitSprite } from '../art/sprites';
import { ArmyList } from '../mobile/ArmyList';
import { idleArmies, idleProvinces, readyCount, underWay } from '../toDo';
import { buildingName, UNIT_NAME } from '../words';
import { Section } from './parts';

export const TO_DO = 'To do';
/** the rows shown before the rest is asked for */
const ROWS = 6;
const row = 'flex min-h-11 w-full items-center gap-2.5 py-1 text-left font-body text-[16px] hover:bg-ink/5';
const none = 'font-body text-[15px] italic text-ink/75';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Rows({ children }: { children: ReactNode[] }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="divide-y divide-ink/15">{all ? children : children.slice(0, ROWS)}</ul>
      {children.length > ROWS && <button type="button" onClick={() => setAll((a) => !a)} className="h-11 font-body text-[15px] font-semibold underline underline-offset-2">{all ? 'Show fewer' : `Show all ${children.length}`}</button>}
    </>
  );
}

export function ToDoBody({ view, onProvince, onArmy }: { view: NationView; onProvince(id: ProvinceId, to: 'build' | 'recruit'): void; onArmy(id: ArmyId): void }) {
  const idle = idleProvinces(view), still = idleArmies(view).length, work = underWay(view);
  return (
    <div className="space-y-5">
      <Section title={idle.length ? `Building nothing (${idle.length})` : 'Provinces'}>
        {idle.length ? (
          <Rows>
            {idle.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onProvince(p.id, 'build')} className={row}>
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                  <span className={`shrink-0 text-[14px] ${p.ready ? 'font-semibold text-[#4b5a22]' : 'italic text-ink/70'}`}>{p.ready ? 'Can build now' : 'Too little in store'}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-ink/60" aria-hidden />
                </button>
              </li>
            ))}
          </Rows>
        ) : <p className={none}>All your provinces are at work or fully built for now.</p>}
      </Section>
      <Section title={still ? `Armies (${still} waiting for orders)` : 'Armies'}>
        <ArmyList view={view} onPick={onArmy} />
      </Section>
      {work.length > 0 && (
        <Section title="Under way">
          <Rows>
            {work.map((w) => (
              <li key={`${w.kind}${w.id}`}>
                <button type="button" onClick={() => onProvince(w.id, w.kind)} className={row}>
                  <Sprite name={w.building ? buildingSprite(w.building, true) : unitSprite(w.unit!)} size={30} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate font-semibold">{cap(w.building ? buildingName(w.building, view.provinces[w.id].resource) : UNIT_NAME[w.unit!])}{w.level > 1 && `, level ${w.level}`}</span>
                    <span className="block truncate text-[14px] text-ink/75">{w.name}</span>
                  </span>
                  <span className="shrink-0 text-[14px] text-ink/75">{w.hours} h left</span>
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
  const n = readyCount(view), label = n ? `${TO_DO}: ${n} ${n === 1 ? 'province' : 'provinces'} can build now` : TO_DO;
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={open} className={`relative flex h-11 w-11 items-center justify-center rounded-sm hover:bg-wood-light ${open ? 'text-amber-400' : 'text-amber-100/90'}`}>
      <ListChecks className="h-5 w-5" aria-hidden />
      <ReadyBadge n={n} className="right-0 top-0.5" />
    </button>
  );
}

/** The list in its desktop frame. */
export function ToDoPanel({ onClose, ...body }: Parameters<typeof ToDoBody>[0] & { onClose(): void }) {
  return (
    <aside aria-label={TO_DO} className="absolute bottom-0 right-0 top-0 z-20 flex w-full max-w-[440px] flex-col p-2 sm:p-3">
      <div className="wood-frame flex min-h-0 flex-1 flex-col rounded-sm border border-amber-500/50 p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]">
        <div className="parchment flex min-h-0 flex-1 flex-col rounded-[2px] border border-amber-600/40 text-ink">
          <header className="flex items-center gap-3 border-b border-ink/20 px-4 py-3">
            <h2 className="min-w-0 flex-1 font-display text-[26px] font-bold leading-[1.05] tracking-wide">{TO_DO}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 flex h-11 w-11 items-center justify-center rounded-sm hover:bg-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4"><ToDoBody {...body} /></div>
        </div>
      </div>
    </aside>
  );
}
