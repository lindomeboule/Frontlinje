// Planning a march: which provinces an army passes, whether it turns round on the road first, and where on the last road
// it stops. Pure, and used both by the order itself and by the map while the player drags an army.
import { findPath } from './path';
import type { Route } from './tracks';
import type { Province, ProvinceId } from './types';

/** where a march ends that does not go all the way: `percent` (1–99) of the road from the target towards this neighbour */
export interface MarchStop {
  towards: ProvinceId;
  percent: number;
}

export interface Marching {
  at: ProvinceId;
  path: ProvinceId[];
  routes?: Route[];
  progressM: number;
  /** metres of the last step after which it stands and holds the road; missing = it goes all the way */
  stopM?: number;
  /** it has turned round on the road */
  returning?: true;
}

export interface MarchRequest {
  to: ProvinceId;
  /** by track on every new step that has one */
  tracks?: boolean;
  stop?: MarchStop;
  /** by way of the province ahead, also when turning round is shorter (a track leaving it was chosen) */
  ahead?: boolean;
}

export interface MarchWorld {
  provinces: Province[];
  open(p: ProvinceId): boolean;
  /** the army has an armoured train: `open` then only knows railway provinces of its own, and it takes no track or sea crossing */
  rails?: boolean;
  hasTrack(a: ProvinceId, b: ProvinceId): boolean;
  /** metres of a step for this army */
  length(from: ProvinceId, to: ProvinceId, route: Route): number;
}

/** the army stands on a road where it was told to stop */
export const isHolding = (a: Pick<Marching, 'path' | 'progressM' | 'stopM'>): boolean => a.path.length === 1 && a.stopM !== undefined && a.progressM >= a.stopM;

/**
 * The provinces a march to `to` passes after the step the army is on; null when there is no way. When the shorter way goes
 * back over the road it is on, the first of them is the province it left: it turns round where it is.
 */
export function newSteps(w: MarchWorld, army: Marching, to: ProvinceId, ahead = false): ProvinceId[] | null {
  const way = army.routes?.[0] ?? 'road';
  if (!army.path.length || (army.progressM <= 0 && way !== 'sail')) return findPath(w.provinces, army.at, to, w.open);
  const on = findPath(w.provinces, army.path[0], to, w.open);
  if (way === 'sail' || (ahead && on) || !w.open(army.at)) return on;
  const back = findPath(w.provinces, army.at, to, w.open);
  if (!back) return on;
  const metresOf = (from: ProvinceId, steps: ProvinceId[]) => {
    let sum = 0;
    for (const p of steps) {
      sum += w.length(from, p, 'road');
      from = p;
    }
    return sum;
  };
  if (on && w.length(army.at, army.path[0], way) - army.progressM + metresOf(army.path[0], on) <= army.progressM + metresOf(army.at, back)) return on;
  return [army.at, ...back];
}

/** The march as asked for, or why there is none: 'here' = nothing to do, 'closed' = no way that may be used. */
export function planMarch(w: MarchWorld, army: Marching, req: MarchRequest): Marching | 'here' | 'closed' {
  const { to, stop } = req;
  const wayOf = (a: ProvinceId, b: ProvinceId): Route => (req.tracks === true && !w.rails && w.hasTrack(a, b) ? 'track' : 'road');
  // not yet a step on the way: it can go anywhere from where it stands. A voyage goes on to its port.
  const current: Route = army.routes?.[0] ?? 'road';
  const marching = army.path.length > 0 && (army.progressM > 0 || current === 'sail');
  const link = stop && w.provinces[to].neighbors.find((e) => e.to === stop.towards);
  // an armoured train does not cross the sea
  const rails = w.rails === true;
  if (stop && (!link || link.sea || !w.open(stop.towards) || !w.open(to))) return 'closed';

  /** the same step walked the other way, from where it is now */
  const turned = (): Marching => ({ at: army.path[0], path: [army.at], routes: [current], progressM: Math.max(0, w.length(army.at, army.path[0], current) - army.progressM), returning: true });
  const onward = (): Marching => ({ at: army.at, path: [army.path[0]], routes: [current], progressM: army.progressM });

  // a place on the very road it is on: ahead of it, or behind it
  if (stop && marching && current !== 'sail') {
    const ahead = to === army.at && stop.towards === army.path[0], behind = to === army.path[0] && stop.towards === army.at;
    if (ahead || behind) {
      const length = w.length(army.at, army.path[0], current);
      const goal = metres(length, ahead ? stop.percent : 100 - stop.percent);
      if (goal >= army.progressM) return { ...onward(), stopM: goal };
      return { ...turned(), stopM: length - goal };
    }
  }

  const start = marching ? army.path[0] : army.at;
  const route = newSteps(w, army, to, req.ahead === true);
  if (route === null) return 'closed';
  if (rails) {
    let from = route[0] === army.at && marching ? army.at : start;
    for (const p of route[0] === from ? route.slice(1) : route) {
      if (w.provinces[from].neighbors.find((e) => e.to === p)?.sea) return 'closed';
      from = p;
    }
  }
  const back = marching && current !== 'sail' && route[0] === army.at;
  const plan: Marching = back ? turned() : marching ? onward() : { at: army.at, path: [], routes: [], progressM: 0 };
  let last = back ? army.at : start;
  for (const p of back ? route.slice(1) : route) {
    plan.path.push(p);
    plan.routes!.push(wayOf(last, p));
    last = p;
  }
  if (stop) {
    const before = plan.path.length > 1 ? plan.path[plan.path.length - 2] : plan.at;
    let percent = stop.percent;
    // coming from that side it stops before it gets to the town, instead of going there and back
    if (plan.path.length && before === stop.towards) percent = 100 - percent;
    else {
      plan.path.push(stop.towards);
      plan.routes!.push(wayOf(to, stop.towards));
    }
    const end = plan.path.length - 1, from = end ? plan.path[end - 1] : plan.at;
    plan.stopM = metres(w.length(from, plan.path[end], plan.routes![end]), percent);
  }
  return plan.path.length ? plan : 'here';
}

const metres = (length: number, percent: number): number => Math.max(1, Math.min(length - 1, Math.round((length * percent) / 100)));
