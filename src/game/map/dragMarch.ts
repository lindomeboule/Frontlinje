// Dragging an army: what letting go of it here would do. A town or its land is a march there; a point on a road is a
// march to that point, where the army stops and holds the road. Pure; the map draws what it returns while the pointer moves.
import { MSG } from '../../sim/messages';
import { isHolding, planMarch, type MarchRequest, type Marching } from '../../sim/march';
import type { ArmyView, NationView, Order, ProvinceId } from '../../sim';
import { sample } from '../glmap/geom';
import { marchWorld } from './marchWorld';
import { etaLabel, hoursLeft } from './marks';
import { foesOnWay } from './surprise';
import { marchOdds, type OddsLine } from './odds';
import { legPoint, type LegKind } from './roads';
import { routeLegs } from './routeOrders';

type P = [number, number];

export interface DragPlan {
  /** the order that letting go gives; null when the army cannot go there (or would stay where it is) */
  order: Order | null;
  /** the way it would take, in map km */
  line: P[];
  /** where it would end */
  end: P;
  /** "Kalmar · 5 h", or why not */
  label: string;
  /** how a battle there would go, when there is one */
  odds?: OddsLine;
  /** it marches into a country at peace: that would be war */
  attack?: true;
}

export { marchWorld } from './marchWorld';

/** px from a town's centre that still mean the town, and from a road that mean the road */
const TOWN_PX = 18, ROAD_PX = 12;
/** further out than this the roads hardly show, so only towns and their land count */
const ROADS_KM_PER_PX = 9;

const near = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** the point of a road nearest to `at`: its distance in km and the share of the way from a to b */
function onRoad(a: P, b: P, kind: LegKind, at: P): { km: number; share: number } {
  let km = Infinity, share = 0;
  for (let i = 1; i < 100; i++) {
    const d = near(legPoint(a, b, i / 100, kind), at);
    if (d < km) (km = d), (share = i);
  }
  return { km, share };
}

export function dragPlan(view: NationView, army: ArmyView, at: P, kmPerPx: number, province: ProvinceId | null, preferTracks: boolean): DragPlan {
  const provinces = view.provinces, refused = (label: string): DragPlan => ({ order: null, line: [], end: at, label });
  const world = marchWorld(view, army), closed = world.rails ? MSG.trainNeedsRails.split('.')[0] : MSG.noAccess;
  const tracks = preferTracks ? { tracks: true } : {};
  const weigh = (req: MarchRequest) => {
    // a town in a country at peace can be marched on too: an attack without warning
    const foes = req.stop ? [] : (foesOnWay(view, army, req.to) ?? []);
    const plan = planMarch(foes.length ? marchWorld(view, army, foes) : world, army, req);
    if (typeof plan === 'string') return plan;
    const next = { ...army, routes: undefined, stopM: undefined, ...plan } as ArmyView & Marching;
    return { req, foes, next, hours: hoursLeft(view, next) ?? 0 };
  };

  // the town under the pointer, else the road under it, else the land under it
  const town = province !== null && near(provinces[province].center, at) <= TOWN_PX * kmPerPx ? province : null;
  let road: { a: ProvinceId; b: ProvinceId; share: number; km: number } | null = null;
  if (town === null && kmPerPx <= ROADS_KM_PER_PX)
    for (const p of provinces) {
      if (!p.visible) continue;
      for (const e of p.neighbors) {
        if (e.sea || e.to < p.id || !provinces[e.to].visible) continue;
        const q = provinces[e.to].center, reach = near(p.center, q);
        if (near(p.center, at) > reach * 1.1 || near(q, at) > reach * 1.1) continue;
        const own = army.path.length > 0 && ((army.at === p.id && army.path[0] === e.to) || (army.at === e.to && army.path[0] === p.id));
        const kind: LegKind = own ? (army.onTrack ? 'track' : 'road') : preferTracks && e.track ? 'track' : 'road';
        const hit = onRoad(p.center, q, kind, at);
        if (hit.km <= ROAD_PX * kmPerPx && (!road || hit.km < road.km)) road = { a: p.id, b: e.to, ...hit };
      }
    }

  let best: Exclude<ReturnType<typeof weigh>, string> | null = null;
  if (road) {
    // the point can be reached from either end: the quicker way
    for (const req of [
      { to: road.a, stop: { towards: road.b, percent: road.share }, ...tracks },
      { to: road.b, stop: { towards: road.a, percent: 100 - road.share }, ...tracks },
    ]) {
      const w = weigh(req);
      if (typeof w !== 'string' && (!best || w.hours < best.hours)) best = w;
    }
    if (!best) return refused(closed);
  } else {
    const to = town ?? province;
    if (to === null) return refused('');
    const w = weigh({ to, ...tracks });
    // called back before it has taken a step
    if (w === 'here' && army.path.length) return { order: { type: 'move', nation: view.me, army: army.id, to }, line: [], end: [...provinces[to].center], label: provinces[to].name };
    if (w === 'here') return refused('');
    if (w === 'closed') return refused(closed);
    best = w;
  }

  const legs = routeLegs(view, { ...best.next, stepM: undefined }), line = legs.flatMap((l) => sample((t) => legPoint(l.a, l.b, t, l.track ? 'track' : 'road'), 12, l.from, l.to));
  const odds = road ? null : marchOdds(view, army, best.req.to, preferTracks);
  const where = road ? 'Stop on the road' : provinces[best.req.to].name;
  return {
    order: { type: 'move', nation: view.me, army: army.id, ...best.req, ...(best.foes.length ? { surprise: best.foes } : {}) },
    line,
    end: line[line.length - 1] ?? at,
    label: isHolding(best.next) ? 'Stop here' : `${where} · ${etaLabel(best.hours)}`,
    ...(odds ? { odds } : {}),
    ...(best.foes.length ? { attack: true as const } : {}),
  };
}
