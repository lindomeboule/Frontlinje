// The production list of a country: what it means to build and recruit, in the order its player wants it. Nothing on it is paid for
// before it starts. Every step the list is read from the top: what can start does, and what cannot be paid yet keeps its goods from
// everything below it, so that the country saves for what matters most.
import { buildCost, canRecruit, levelOf, MAX_LEVEL, opensOn, recruitCost, recruitSteps, workSteps } from './buildings';
import { DRONES_MAX } from './drones';
import { MSG } from './messages';
import { eraOf } from '../world/scenarios';
import { hasBuilding, hasUnit } from '../world/eras';
import { airfieldRoom, isPlane, planesOf } from './planes';
import { plannedLevel, queuePlaces } from './queue';
import { BUILDINGS, PLANE_TYPES, RECRUIT_TYPES, STOCK_KEYS, type Building, type GameState, type Nation, type PlanItem, type Province, type ProvinceId, type Recruit, type Stock } from './types';

/** the most a country can have on its list */
export const PLAN_MOST = 50;

type Land = Pick<Province, 'id' | 'owner' | 'buildings' | 'levels' | 'construction' | 'recruiting' | 'buildQueue' | 'recruitQueue' | 'planes' | 'drones'>;

/** how a line stands: it starts at the next step; waits for what is being made in its province; lacks goods; or cannot be made there now */
export type PlanStand =
  | { is: 'starts' }
  | { is: 'turn'; /** the tick the work before it is done; missing: another line of the list, or a paid one, is before it */ done?: number }
  | { is: 'lacks'; missing: Partial<Stock>; /** the same with what the lines above it still lack: all the country must gain first */ short: Partial<Stock> }
  | { is: 'blocked' }
  /** it is no longer the country's to make */
  | { is: 'gone' };

/** The level a building will have when all that is under way, paid for or on the list is done. */
export const levelAhead = (p: Pick<Province, 'id' | 'buildings' | 'levels' | 'construction' | 'buildQueue'>, plan: readonly PlanItem[] | undefined, b: Building): number =>
  plannedLevel(p, b) + (plan ?? []).filter((i) => i.province === p.id && i.building === b).length;

/** How many wait in a province, paid for or on the list. */
export const waitingIn = (p: Pick<Province, 'id' | 'buildQueue' | 'recruitQueue'>, plan: readonly PlanItem[] | undefined, kind: 'build' | 'recruit'): number =>
  ((kind === 'build' ? p.buildQueue : p.recruitQueue)?.length ?? 0) + (plan ?? []).filter((i) => i.province === p.id && (i.building !== undefined) === (kind === 'build')).length;

/** there is no room for one more of these where they are kept */
function noRoom(flights: GameState['flights'], p: Land, unit: Recruit): boolean {
  if (unit === 'drone') return (p.drones ?? 0) >= DRONES_MAX;
  return isPlane(unit) && planesOf({ flights }, p) >= airfieldRoom(p);
}

/** Reads the list from the top. The same for the game and for what the player is shown. */
export function standings(plan: readonly PlanItem[], owner: number, stock: Stock, provinces: readonly Land[], flights?: GameState['flights']): PlanStand[] {
  const free = { ...stock }, owed: Partial<Stock> = {}, taken = new Set<string>();
  return plan.map((item): PlanStand => {
    const p = provinces[item.province];
    if (!p || p.owner !== owner) return { is: 'gone' };
    const level = item.building ? levelOf(p, item.building) + 1 : 0;
    if (level > MAX_LEVEL) return { is: 'gone' };
    const slot = `${p.id}${item.building ? 'b' : 'r'}`, now = item.building ? p.construction : p.recruiting;
    if (taken.has(slot) || (item.building ? p.buildQueue : p.recruitQueue)) return { is: 'turn' };
    if (now) {
      taken.add(slot);
      return { is: 'turn', done: now.done };
    }
    if (item.unit && (!canRecruit(p, item.unit) || noRoom(flights, p, item.unit))) return { is: 'blocked' };
    taken.add(slot);
    const cost = item.building ? buildCost(item.building, level) : recruitCost(item.unit!), missing: Partial<Stock> = {}, short: Partial<Stock> = {};
    for (const k of STOCK_KEYS) {
      const price = cost[k] ?? 0;
      if (price > free[k]) {
        missing[k] = price - free[k];
        short[k] = owed[k] = (owed[k] ?? 0) + price - free[k];
      }
      free[k] = Math.max(0, free[k] - price);
    }
    return Object.keys(missing).length ? { is: 'lacks', missing, short } : { is: 'starts' };
  });
}

/** Starts and pays for what the list allows now, and strikes what is no longer the country's to make. */
export function runPlan(state: GameState, nation: Nation): void {
  if (!nation.plan) return;
  const stands = standings(nation.plan, nation.id, nation.stock, state.provinces, state.flights);
  const again: PlanItem[] = [];
  const stays = nation.plan.filter((item, i) => {
    if (stands[i].is === 'gone') return false;
    if (stands[i].is !== 'starts') return true;
    const p = state.provinces[item.province];
    const cost = item.building ? buildCost(item.building, levelOf(p, item.building) + 1) : recruitCost(item.unit!);
    for (const k of STOCK_KEYS) nation.stock[k] -= cost[k] ?? 0;
    if (item.building) p.construction = { building: item.building, done: state.tick + workSteps(p, item.building, undefined, nation.perks?.faster) };
    else p.recruiting = { unit: item.unit!, done: state.tick + recruitSteps(p, item.unit!) };
    if (item.again) again.push(item);
    return item.again === true;
  });
  for (const item of again) takeTurns(stays, item);
  keep(nation, stays);
}

/** A unit that is recruited over and over keeps its place, but lets the others that wait in its province have their turn between. */
function takeTurns(plan: PlanItem[], item: PlanItem): void {
  const at = plan.indexOf(item), last = plan.reduce((n, i, at) => (i.unit !== undefined && i.province === item.province ? at : n), at);
  if (last > at) plan.splice(last, 0, ...plan.splice(at, 1));
}

/** Has a unit of the list recruited over and over, or once; a text says why not. */
export function repeatPlan(nation: Nation, id: number, on: boolean): string | null {
  const item = nation.plan?.find((i) => i.id === id);
  if (!item) return MSG.notInQueue;
  if (item.unit === undefined) return MSG.onlyUnitsRepeat;
  if (on) item.again = true;
  else delete item.again;
  return null;
}

function keep(nation: Nation, plan: PlanItem[]): void {
  if (plan.length) nation.plan = plan;
  else delete nation.plan;
}

/** Puts a line at the end of the list; a text says why not. */
export function addToPlan(state: GameState, nation: Nation, at: ProvinceId, building?: Building, unit?: Recruit): string | null {
  const p = state.provinces[at];
  if (!p) return MSG.unknownProvince;
  if (p.owner !== nation.id) return MSG.notYourProvince;
  if ((building === undefined) === (unit === undefined)) return MSG.invalidOrder;
  if (building !== undefined) {
    if (!BUILDINGS.includes(building)) return MSG.unknownBuilding;
    if (!hasBuilding(eraOf(state.map), building)) return MSG.notThen;
    if (building === 'harbour' && p.terrain !== 'coast') return MSG.notCoastal;
    const level = levelAhead(p, nation.plan, building) + 1;
    if (level > MAX_LEVEL) return MSG.fullyBuilt;
    const opens = opensOn(state, level);
    if (opens !== null) return MSG.levelOpens(level, opens);
  } else {
    if (unit !== 'drone' && !(PLANE_TYPES as readonly Recruit[]).includes(unit!) && !(RECRUIT_TYPES as readonly Recruit[]).includes(unit!)) return MSG.unknownUnit;
    if (!hasUnit(eraOf(state.map), unit!)) return MSG.notThen;
    if (!canRecruit(p, unit!)) return MSG.buildingMissing;
  }
  if (waitingIn(p, nation.plan, building !== undefined ? 'build' : 'recruit') >= queuePlaces(nation)) return MSG.queueFull(queuePlaces(nation));
  if ((nation.plan?.length ?? 0) >= PLAN_MOST) return MSG.planFull(PLAN_MOST);
  nation.planned = (nation.planned ?? 0) + 1;
  nation.plan = [...(nation.plan ?? []), { id: nation.planned, province: at, ...(building !== undefined ? { building } : { unit }) }];
  return null;
}

/** Nothing more is to be made in a province that is lost. */
export function strikeProvince(nation: Nation | undefined, province: ProvinceId): void {
  if (nation?.plan) keep(nation, nation.plan.filter((i) => i.province !== province));
}

/** Moves a line to a place in the list (0: the top), or strikes it (null). */
export function changePlan(nation: Nation, id: number, to: number | null): boolean {
  const item = nation.plan?.find((i) => i.id === id);
  if (!item) return false;
  const rest = nation.plan!.filter((i) => i !== item);
  if (to !== null) rest.splice(Math.min(to, rest.length), 0, item);
  keep(nation, rest);
  return true;
}
