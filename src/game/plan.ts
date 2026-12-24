// The production list as the player reads it: what each line is, and what it waits for. No React.
import { canRecruit, plannedLevel, standings, STEPS_PER_DAY, STEPS_PER_HOUR, STOCK_KEYS, type Building, type NationView, type PlanStand, type ProvinceId, type Recruit, type Stock } from '../sim';
import { unlockText } from './costText';
import { inTime } from './realTime';
import { buildingName, STOCK_NAME, UNIT_NAME } from './words';

export interface PlanRow {
  id: number;
  province: ProvinceId;
  place: string;
  building?: Building;
  unit?: Recruit;
  name: string;
  /** what it waits for */
  note: string;
  /** it is recruited over and over */
  again: boolean;
  /** goods are lacking: the line the country saves for */
  lacks: boolean;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const and = (list: string[]): string => list.join(', ').replace(/, ([^,]+)$/, ' and $1');

/** Hours until a day's change has brought what is short, counting the lines above; null when it never does. */
export function hoursToSave(view: Pick<NationView, 'income' | 'needs' | 'tick'>, short: Partial<Stock>): number | null {
  let days = 1;
  for (const k of STOCK_KEYS) {
    if (!short[k]) continue;
    const net = view.income[k] - (k === 'money' ? 0 : view.needs[k]);
    if (net <= 0) return null;
    days = Math.max(days, Math.ceil(short[k]! / net));
  }
  // stores are filled at the end of each day
  return (days * STEPS_PER_DAY - (view.tick % STEPS_PER_DAY)) / STEPS_PER_HOUR;
}

export function planRows(view: NationView): PlanRow[] {
  const plan = view.plan ?? [];
  const stands = standings(plan, view.me, view.stock, view.provinces, view.flights), ahead = new Map<string, number>();
  const rows: PlanRow[] = [];
  plan.forEach((item, i) => {
    const p = view.provinces[item.province], stand = stands[i];
    if (stand.is === 'gone') return;
    let name: string;
    if (item.building) {
      const key = `${item.province}${item.building}`, before = ahead.get(key) ?? 0, level = plannedLevel(p, item.building) + before + 1;
      ahead.set(key, before + 1);
      name = `${buildingName(item.building, p.resource)}${level > 1 ? `, level ${level}` : ''}`;
    } else name = UNIT_NAME[item.unit!];
    rows.push({ id: item.id, province: item.province, place: p.name, building: item.building, unit: item.unit, name: cap(name), note: noteOf(view, stand, item.unit, p), lacks: stand.is === 'lacks', again: item.again === true });
  });
  return rows;
}

function noteOf(view: NationView, stand: PlanStand, unit: Recruit | undefined, p: NationView['provinces'][number]): string {
  if (stand.is === 'starts') return 'Starts next';
  if (stand.is === 'turn') return stand.done === undefined ? 'After what is before it there' : `Its turn comes in ${inTime((stand.done - view.tick) / STEPS_PER_HOUR)}`;
  if (stand.is === 'blocked') return unit && !canRecruit(p, unit) ? unlockText(unit) : 'No room for more there now';
  if (stand.is !== 'lacks') return '';
  const needs = `Needs ${and(STOCK_KEYS.filter((k) => stand.missing[k]).map((k) => `${stand.missing[k]} ${k === 'money' ? 'money' : STOCK_NAME[k]}`))}`;
  const hours = hoursToSave(view, stand.short);
  return hours === null ? `${needs}, and you gain none` : `${needs}, in about ${inTime(hours)}`;
}

/** The list with one line moved to another place. */
export function movedTo<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list], [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Where a dragged line lands: past every line whose middle its own middle has crossed. `tops` and `heights` are those of the lines at rest. */
export function dropPlace(tops: readonly number[], heights: readonly number[], from: number, dy: number): number {
  const middle = (i: number) => tops[i] + heights[i] / 2, at = middle(from) + dy;
  let to = from;
  while (to + 1 < tops.length && at > middle(to + 1)) to++;
  while (to > 0 && at < middle(to - 1)) to--;
  return to;
}

