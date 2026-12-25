// What waits for the player: provinces that build nothing, armies that stand still, and what is being made. No React.
import { hasBuilding } from '../world/eras';
import { eraOf } from '../world/scenarios';
import {
  BUILDINGS, buildCost, canAfford, dailyYield, dayPercent, goodsPercent, levelOf, MAX_LEVEL, moraleCap, opensOn, plannedLevel, project, regionBonuses, RESOURCES, SHORTAGE_MORALE_FLOOR, SHORTAGE_MORALE_LOSS, STEPS_PER_HOUR, STOCK_KEYS, waitingIn,
  type ArmyId, type Building, type NationView, type ProvinceId, type ProvinceView, type Recruit, type Resource,
} from '../sim';
import { PLAN_MOST } from '../sim/plan';
import { stateContext } from './text';

export interface IdleProvince {
  id: ProvinceId;
  name: string;
  /** there is something to build here that the stores can pay for now */
  ready: boolean;
  /** what it could well build next */
  next?: { building: Building; level: number };
}
export interface Work {
  id: ProvinceId;
  name: string;
  kind: 'build' | 'recruit';
  building?: Building;
  unit?: Recruit;
  /** the level a building is being raised to */
  level: number;
  hours: number;
}

/** what can be ordered here today: a harbour only where a fleet has water to sail, a level only when its day has come */
const buildable = (view: NationView, p: ProvinceView): { b: Building; level: number }[] =>
  BUILDINGS.map((b) => ({ b, level: plannedLevel(p, b) + 1 })).filter(
    ({ b, level }) => level <= MAX_LEVEL && hasBuilding(eraOf(view.map), b) && (b !== 'harbour' || level > 1 || (p.terrain === 'coast' && (p.sails?.length ?? 0) > 0)) && opensOn(view, level) === null,
  );

/** What is worth building first: what brings in more, somewhere to recruit, then a second level of what brings in more; else the first there is. */
function suggest(view: NationView, p: ProvinceView): { building: Building; level: number } | undefined {
  const can = buildable(view, p);
  const recruits = view.provinces.some((q) => q.owner === view.me && (q.buildings.includes('barracks') || q.construction?.building === 'barracks')) || (view.plan ?? []).some((i) => i.building === 'barracks');
  const wish: [Building, number][] = [...(recruits ? [] : [['barracks', 1] as [Building, number]]), ['works', 1], ['trade', 1], ['works', 2], ['trade', 2], ['hospital', 1], ['barracks', 1]];
  for (const [b, level] of wish) if (can.some((c) => c.b === b && c.level === level)) return { building: b, level };
  const first = [...can].sort((a, b) => a.level - b.level)[0];
  return first && { building: first.b, level: first.level };
}

/** Own provinces that build nothing though they could: those with something to afford first, the capital before the rest. */
export function idleProvinces(view: NationView): IdleProvince[] {
  const capital = view.nations[view.me]?.capital, rows: IdleProvince[] = [];
  for (const p of view.provinces) {
    if (p.owner !== view.me || p.construction || waitingIn(p, view.plan, 'build')) continue; // what is on the production list is seen to
    const list = buildable(view, p);
    if (list.length) rows.push({ id: p.id, name: p.name, ready: list.some(({ b, level }) => canAfford(view.stock, buildCost(b, level))), next: suggest(view, p) });
  }
  return rows.sort((a, b) => Number(b.ready) - Number(a.ready) || Number(b.id === capital) - Number(a.id === capital) || a.name.localeCompare(b.name, 'en'));
}

/** so many go on the production list at one press: a match takes no more orders than that at once */
export const ALL_MOST = 15;
/** What one press puts on the production list: the next building of every province that builds nothing, as far as the list has room. */
export function allNext(view: NationView): { province: ProvinceId; building: Building }[] {
  const room = Math.max(0, Math.min(ALL_MOST, PLAN_MOST - (view.plan?.length ?? 0)));
  return idleProvinces(view).flatMap((p) => (p.next ? [{ province: p.id, building: p.next.building }] : [])).slice(0, room);
}

/** The number on the button: how many of them the stores can pay for together, each building what is suggested there. */
export function readyCount(view: NationView): number {
  const left = { ...view.stock };
  let n = 0;
  for (const { ready, next } of idleProvinces(view)) {
    const cost = ready && next ? buildCost(next.building, next.level) : null;
    if (!cost || !canAfford(left, cost)) continue;
    for (const k of STOCK_KEYS) left[k] -= cost[k] ?? 0;
    n++;
  }
  return n;
}

/** Own armies nothing has been asked of. One that has dug in stands guard on purpose. */
export const idleArmies = (view: NationView): ArmyId[] =>
  view.armies.filter((a) => a.owner === view.me && !a.path.length && !a.inBattle && !a.dugIn && !a.patrol && !a.work && a.bombard === undefined).map((a) => a.id);

/** What the player's provinces are making, the first to be done first. */
export function underWay(view: NationView): Work[] {
  const hours = (done: number) => (done - view.tick) / STEPS_PER_HOUR;
  return view.provinces
    .filter((p) => p.owner === view.me)
    .flatMap((p): Work[] => [
      ...(p.construction ? [{ id: p.id, name: p.name, kind: 'build' as const, building: p.construction.building, level: levelOf(p, p.construction.building) + 1, hours: hours(p.construction.done) }] : []),
      ...(p.recruiting ? [{ id: p.id, name: p.name, kind: 'recruit' as const, unit: p.recruiting.unit, level: 1, hours: hours(p.recruiting.done) }] : []),
    ])
    .sort((a, b) => a.hours - b.hours || a.id - b.id);
}

export interface ProvinceRow {
  id: ProvinceId;
  name: string;
  /** of its good, in a day as things stand today */
  perDay: number;
  /** percent more its own buildings give */
  extra: number;
  morale: number;
  /** where its morale ends up if nothing changes; the same as `morale` when it stands still */
  towards: number;
  work: Work[];
}
/** What moves morale in the whole country as things stand: points off the highest for wars, and points lost a day for what is missing. */
export function moraleTrend(view: NationView): { wars: number; lost: number } {
  const short = RESOURCES.filter((g) => view.stock[g] + view.income[g] < view.needs[g] && !(g === 'food' && view.autoFood && view.stock.money > 0)).length;
  const unpaid = view.stock.money + view.income.money < 0 ? 1 : 0;
  return { wars: view.projection?.warMorale ?? 0, lost: (short + unpaid) * SHORTAGE_MORALE_LOSS };
}

/** Where a province's morale is heading (the rules are those of dailyUpdate). */
function moraleTowards(p: ProvinceView, morale: number, t: ReturnType<typeof moraleTrend>): number {
  const limit = Math.max(0, moraleCap(p) - t.wars);
  // while something is missing it never rises, and falls no further than the floor
  return t.lost ? Math.min(limit, morale, SHORTAGE_MORALE_FLOOR) : limit;
}

export interface GoodGroup {
  good: Resource;
  perDay: number;
  provinces: ProvinceRow[];
}

/** Own provinces by the good they make, those that give the most first. The sums are the country's income of each good. */
export function provincesByGood(view: NationView): GoodGroup[] {
  const regions = regionBonuses(view.provinces), work = underWay(view), trend = moraleTrend(view);
  const mine = view.provinces.filter((p) => p.owner === view.me);
  return RESOURCES.map((good) => {
    const provinces = mine
      .filter((p) => p.resource === good)
      .map((p): ProvinceRow => {
        const morale = p.morale ?? 0;
        return { id: p.id, name: p.name, extra: goodsPercent(p), morale, towards: moraleTowards(p, morale, trend), perDay: dailyYield({ ...p, morale }, regions[p.id], view.factoryBonus, dayPercent(view.today, p), view.mood)[0], work: work.filter((w) => w.id === p.id) };
      })
      .sort((a, b) => b.perDay - a.perDay || a.name.localeCompare(b.name, 'en'));
    return { good, perDay: provinces.reduce((n, p) => n + p.perDay, 0), provinces };
  });
}
