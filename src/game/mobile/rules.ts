import { newSteps, RESOURCES, type ArmyId, type ArmyView, type NationView, type Order, type ProvinceId, type Resource } from '../../sim';
import type { Route } from '../../sim/tracks';
import type { Selection } from '../input';
import { marchWorld } from '../map/dragMarch';
import { foesOnWay } from '../map/surprise';
import { hoursLeft } from '../map/marks';
import { PICK_HINT, PICK_REFUSED, pickOrder, targetsOf, type PickAction } from '../map/armyActions';
import { marchStart } from '../map/routeOrders';

/** The phone layout is used on narrow screens, and on short touch screens (a phone held sideways). */
export const PHONE_QUERY = '(max-width: 767.98px), (pointer: coarse) and (max-height: 499.98px)';

export function isPhoneLayout(m: { width: number; height: number; coarse: boolean }): boolean {
  return m.width < 768 || (m.coarse && m.height < 500);
}

/** A pointer that moves less than this many px between down and up is a tap. */
const TAP_SLOP = 8;

/** Tells a tap from a pan. A gesture that ever had two pointers down is never a tap. */
export class TapTracker {
  private start = new Map<number, [number, number]>();
  private moved = false;
  private multi = false;

  down(id: number, x: number, y: number): void {
    if (this.start.size === 0) {
      this.moved = false;
      this.multi = false;
    }
    this.start.set(id, [x, y]);
    if (this.start.size > 1) this.multi = true;
  }

  move(id: number, x: number, y: number): void {
    const s = this.start.get(id);
    if (s && Math.hypot(x - s[0], y - s[1]) >= TAP_SLOP) this.moved = true;
  }

  /** true when this release ends a tap */
  up(id: number, x: number, y: number): boolean {
    const s = this.start.get(id);
    if (!s) return false;
    this.move(id, x, y);
    this.start.delete(id);
    return !this.moved && !this.multi;
  }

  /** A pointercancel: no pointerup follows, so forget every pointer; the next down starts fresh. */
  cancel(): void {
    this.start.clear();
    this.moved = true;
    this.multi = false;
  }
}

export type TargetMode =
  | { kind: 'off' }
  | { kind: 'choosing'; army: ArmyId; hint: string; action?: PickAction }
  | { kind: 'confirm'; army: ArmyId; to: ProvinceId; action?: PickAction };

export type TargetEvent =
  | { kind: 'start'; army: ArmyId; action?: PickAction }
  | { kind: 'tapProvince'; province: ProvinceId }
  | { kind: 'tapArmy'; army: ArmyId }
  | { kind: 'tapSea' }
  | { kind: 'cancel' }
  | { kind: 'march' }
  | { kind: 'view' };

const HINT = 'Tap where the army should go';
const REFUSED = "The army can't go there";
const OFF: TargetMode = { kind: 'off' };

/**
 * Mirrors how applyOrder checks a 'move' order (src/sim/orders.ts): the route starts where the army is
 * heading, goes only through land the nation may enter (own land, or land of a nation it is not at
 * peace with; relations.canEnter needs the full state, so the view's owner and relation are used),
 * and a stationary army cannot be sent where it already stands.
 */
export function canEnter(view: NationView, army: ArmyId, to: ProvinceId): boolean {
  const a = view.armies.find((x) => x.id === army);
  if (!a || a.owner !== view.me || !view.provinces[to]) return false;
  const route = newRoute(view, a, to);
  return route !== null && (route.length > 0 || a.path.length > 0);
}

/** the steps a new march to `to` takes, from where the army is heading (see canEnter); null when there is no way */
function newRoute(view: NationView, a: ArmyView, to: ProvinceId): ProvinceId[] | null {
  const foes = foesOnWay(view, a, to);
  return foes && newSteps(marchWorld(view, a, foes), a, to);
}

/** is there a track out of where the army is, so that the choice between road and track means something? */
export function hasTrack(view: NationView, army: ArmyId): boolean {
  const a = view.armies.find((x) => x.id === army);
  return a !== undefined && view.provinces[marchStart(a).from].neighbors.some((e) => e.track);
}

export interface RouteChoice { route: Route; label: 'Main road' | 'Track'; hours: number }

/**
 * The ways to march to `target`: the main road, and the track when the first new step has one (only that step can take
 * a track, and a step already being walked is never offered: the new march starts after it). Each with the hours the
 * whole march takes from now. One entry when there is no track; none when the army cannot go there.
 */
export function routeChoices(view: NationView, army: ArmyView, target: ProvinceId): RouteChoice[] {
  if (!canEnter(view, army.id, target)) return [];
  const route = newRoute(view, army, target) ?? [];
  const { from } = marchStart(army);
  const edge = route.length && !turnsRound(army, route) ? view.provinces[from].neighbors.find((e) => e.to === route[0]) : undefined;
  const road: RouteChoice = { route: 'road', label: 'Main road', hours: plannedHours(view, army, route, () => 'road') };
  return edge?.track && route.length
    ? [road, { route: 'track', label: 'Track', hours: plannedHours(view, army, route, (i) => (i === 0 ? 'track' : 'road')) }]
    : [road];
}

const turnsRound = (army: ArmyView, route: ProvinceId[]): boolean => army.path.length > 0 && army.progressM > 0 && army.routes?.[0] !== 'sail' && route[0] === army.at;

/** the hours a march along `route` (the new steps) takes from now, each new step by the way `wayOf` gives; the step under way stays as it is */
function plannedHours(view: NationView, army: ArmyView, route: ProvinceId[], wayOf: (newStep: number) => Route): number {
  const marching = army.path.length > 0 && (army.progressM > 0 || army.routes?.[0] === 'sail');
  // the way goes back over the road it is on: it turns round where it is (see planMarch)
  if (turnsRound(army, route)) {
    const back = route.slice(1);
    return hoursLeft(view, { ...army, at: army.path[0], path: [army.at, ...back], routes: [army.routes?.[0] ?? 'road', ...back.map((_, i) => wayOf(i + 1))], progressM: Math.max(0, army.stepM - army.progressM), stopM: undefined }) ?? 0;
  }
  const path = marching ? [army.path[0], ...route] : route;
  const fresh = route.map((_, i) => wayOf(i));
  const routes: Route[] = marching ? [army.routes?.[0] ?? 'road', ...fresh] : fresh;
  return hoursLeft(view, { ...army, path, routes: routes.slice(0, path.length), progressM: marching ? army.progressM : 0, stopM: undefined }) ?? 0;
}

/**
 * "Prefer tracks": the whole march by track wherever a new step has one. Offered only when at least one new step has a track
 * (the step being walked never counts: it keeps its way). Null when there is nothing to prefer, or the army cannot go there.
 */
export function preferTracksChoice(view: NationView, army: ArmyView, target: ProvinceId): { hours: number } | null {
  if (!canEnter(view, army.id, target)) return null;
  const route = newRoute(view, army, target) ?? [];
  let at = marchStart(army).from;
  const tracks = route.map((to) => {
    const t = !!view.provinces[at].neighbors.find((e) => e.to === to)?.track;
    at = to;
    return t;
  });
  if (!tracks.some(Boolean)) return null;
  return { hours: plannedHours(view, army, route, (i) => (tracks[i] ? 'track' : 'road')) };
}

/** "950", "8400", "12k", "1.2M": an amount short enough for the phone's top bar */
export function shortAmount(n: number): string {
  const v = Math.max(0, Math.floor(n));
  const fmt = (x: number) => (x < 10 ? String(Math.round(x * 10) / 10) : String(Math.round(x)));
  if (v < 10_000) return String(v);
  if (v < 999_500) return `${fmt(v / 1000)}k`;
  return `${fmt(v / 1_000_000)}M`;
}

/** A change in the top bar: '+12', '−1.2k', '±0'. */
export const shortChange = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '±') + (Math.abs(n) < 10 ? Math.abs(n) : Math.abs(n) < 1000 ? shortAmount(Math.abs(n)) : `${Math.abs(n) < 9950 ? (Math.abs(n) / 1000).toFixed(1).replace(/\.0$/, '') : Math.round(Math.abs(n) / 1000)}k`);

/** The goods shown red in the top bar: under a day's use, or run out. */
export function lowGoods(view: Pick<NationView, 'stock' | 'needs'>): Set<Resource> {
  const low = new Set<Resource>();
  for (const g of RESOURCES) if (view.stock[g] <= 0 || view.stock[g] < view.needs[g]) low.add(g);
  return low;
}

function pick(view: NationView, mode: TargetMode & { army: ArmyId }, province: ProvinceId): { mode: TargetMode } {
  const action = mode.kind === 'off' ? undefined : mode.action;
  const a = view.armies.find((x) => x.id === mode.army);
  // an order with a target (sail, bombard, build road) accepts only that order's targets
  const ok = action ? a !== undefined && targetsOf(view, a, action).includes(province) : canEnter(view, mode.army, province);
  return ok
    ? { mode: { kind: 'confirm', army: mode.army, to: province, ...(action ? { action } : {}) } }
    : { mode: { kind: 'choosing', army: mode.army, hint: action ? PICK_REFUSED[action] : REFUSED, ...(action ? { action } : {}) } };
}

/** One step of the army target mode: where to go next, and what to select or order. */
export function targetStep(
  mode: TargetMode, event: TargetEvent, view: NationView,
): { mode: TargetMode; select?: Selection; order?: Order } {
  const mine = (id: ArmyId) => {
    const a = view.armies.find((x) => x.id === id);
    return a !== undefined && a.owner === view.me && !a.inBattle;
  };
  if (event.kind === 'start') {
    if (!mine(event.army)) return { mode };
    const a = view.armies.find((x) => x.id === event.army)!;
    if (!event.action) return { mode: { kind: 'choosing', army: event.army, hint: HINT } };
    const targets = targetsOf(view, a, event.action);
    if (!targets.length) return { mode };
    // one end of a track to pave: no need to ask
    if (event.action === 'pave' && targets.length === 1) {
      const order = pickOrder(view, a, 'pave', targets[0]);
      if (order) return { mode: OFF, order };
    }
    return { mode: { kind: 'choosing', army: event.army, hint: PICK_HINT[event.action].tap, action: event.action } };
  }
  if (mode.kind === 'off') return { mode };
  if (event.kind === 'cancel') return { mode: OFF };
  // the army must still be there, free and ours, or the mode ends without an order
  if (!mine(mode.army)) return { mode: OFF };
  switch (event.kind) {
    case 'view':
      return { mode };
    case 'tapSea':
      return { mode: { kind: 'choosing', army: mode.army, hint: mode.action ? PICK_REFUSED[mode.action] : REFUSED, ...(mode.action ? { action: mode.action } : {}) } };
    case 'tapProvince':
      return pick(view, mode, event.province);
    case 'tapArmy': {
      const tapped = view.armies.find((a) => a.id === event.army);
      if (!tapped) return { mode };
      // its own figure ends the mode; another own army is a place to go like any other, or no two could be brought together
      if (tapped.id === mode.army) return { mode: OFF };
      return pick(view, mode, tapped.path.length ? tapped.path[0] : tapped.at);
    }
    case 'march': {
      if (mode.kind !== 'confirm') return { mode };
      if (mode.action) {
        const a = view.armies.find((x) => x.id === mode.army);
        const order = a ? pickOrder(view, a, mode.action, mode.to) : null;
        return order ? { mode: OFF, order } : { mode: OFF };
      }
      return { mode: OFF, order: { type: 'move', nation: view.me, army: mode.army, to: mode.to } };
    }
  }
}
