// What a click on a track line means, and how a march is drawn. Pure; shared by both apps.
import type { World } from '../../world/world';
import { LAND_UNIT_TYPES, type Order, type UnitType } from '../../sim';
import { sailKm } from '../../sim/sea';
import type { Route } from '../../sim/tracks';

type P = [number, number];

/** the neighbours of a province reached by a track (land links only) */
export function trackNeighbours(world: World, province: number): number[] {
  return world.provinces[province].links.filter((l) => !l.sea && l.track).map((l) => l.to);
}

/** one step of a march, for drawing */
export interface Leg {
  a: P;
  b: P;
  track: boolean;
  /** a voyage: drawn as a sea line, not a road */
  sail: boolean;
  /** share of the leg already walked (the first leg of a march under way) */
  from: number;
  /** share of the leg where the march ends, when it stops on the road (the last leg only) */
  to?: number;
}

/** The legs of an army's march, from where it is now; steps by track are marked. Missing routes mean road. */
export function routeLegs(
  view: { provinces: { center: P; neighbors: { to: number; km: number }[] }[] },
  army: { at: number; path: number[]; routes?: Route[]; progressM: number; stepM?: number; stopM?: number },
): Leg[] {
  const legs: Leg[] = [];
  let from = army.at;
  army.path.forEach((to, i) => {
    let share = 0;
    if (i === 0) {
      const e = view.provinces[from].neighbors.find((n) => n.to === to);
      const voyage = army.routes?.[0] === 'sail' ? sailKm(view.provinces[from].center, view.provinces[to].center) * 1000 : 0;
      const length = army.stepM && army.stepM > 0 ? army.stepM : voyage > 0 ? voyage : e ? e.km * 1000 : 0;
      share = length > 0 ? Math.min(0.999, Math.max(0, army.progressM / length)) : 0;
    }
    const leg: Leg = { a: view.provinces[from].center, b: view.provinces[to].center, track: army.routes?.[i] === 'track', sail: army.routes?.[i] === 'sail', from: share };
    if (army.stopM !== undefined && i === army.path.length - 1) {
      const e = view.provinces[from].neighbors.find((n) => n.to === to);
      const length = i === 0 && army.stepM ? army.stepM : (e?.km ?? 0) * 1000;
      if (length > 0) leg.to = Math.max(share, Math.min(1, army.stopM / length));
    }
    legs.push(leg);
    from = to;
  });
  return legs;
}

/**
 * Where an army's next new step starts, and which step of its path that is. An army already marching keeps the step it is on
 * (the sim refuses to change the way of a step being walked), so the new march starts after it: from path[0], at step 1.
 */
export function marchStart(army: { at: number; path: number[]; routes?: Route[]; progressM?: number }): { from: number; step: number } {
  // told to go but not yet a step on the way: it starts afresh
  const walking = army.path.length > 0 && (army.progressM !== 0 || army.routes?.[0] === 'sail');
  return walking ? { from: army.path[0], step: 1 } : { from: army.at, step: 0 };
}

/** ships and no troops: it sails where an army would march */
export const isFleet = (army: { composition?: Record<UnitType, number> }): boolean => !!army.composition && LAND_UNIT_TYPES.every((t) => !army.composition![t]);

/** the march order (a fleet's voyage); with `preferTracks` the sim takes the track on every new step that has one (the step under way keeps its way) */
export function marchOrders(me: number, army: { id: number; composition?: Record<UnitType, number> }, to: number, preferTracks: boolean): Order[] {
  if (isFleet(army)) return [{ type: 'sail', nation: me, army: army.id, to }];
  return [preferTracks ? { type: 'move', nation: me, army: army.id, to, tracks: true } : { type: 'move', nation: me, army: army.id, to }];
}

/** the orders for "march to `to` by the track on the first new step": a move, then the route of that step */
export function trackMarchOrders(me: number, army: { id: number; at: number; path: number[]; routes?: Route[]; progressM?: number }, to: number, preferTracks = false): Order[] {
  const { step } = marchStart(army);
  return [
    // the track leaves the province ahead, so the march goes by way of it
    ...marchOrders(me, army, to, preferTracks).map((o) => (step === 1 && o.type === 'move' ? { ...o, ahead: true } : o)),
    { type: 'route', nation: me, army: army.id, step, route: 'track' },
  ];
}
