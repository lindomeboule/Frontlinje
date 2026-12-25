// What the map draws on and around a province, as pure data: the army pieces, and where buildings and goods stand.
// Sizes and offsets are in screen pixels (the layers keep them fixed at any zoom); only `armyMarker` and `provinceMarks` read a view.
import { rate, rateUnit } from '../realTime';
import { inTime } from '../realTime';
import { HERO_NAME } from '../words';
import { armyPower } from '../../sim/power';
import { goodsPercent, railPercent, workSteps } from '../../sim/buildings';
import { DIG_STEPS, RIVER_STEP_PERCENT, STEPS_PER_HOUR } from '../../sim/balance';
import { fleetSpeed, portSpeed, sailKm } from '../../sim/sea';
import { isPaved } from '../../sim/tracks';
import { PLANE_TYPES, type PlaneType, noUnits, SEA_UNIT_TYPES, UNIT_TYPES, type Building, type PlaceKind, type Resource, type UnitType } from '../../sim/types';
import { dailyYield, dayPercent, regionBonuses, type ArmyView, type NationView, type ProvinceView } from '../../sim';
import type { ArmyMarker } from '../mapModel';
import { armyTitle } from '../screenText';
import { armyPoint } from '../text';
import { sideOf, type MapMode } from './relations';
import { isHolding } from '../../sim/march';
import { rankOf } from '../../sim/veterans';
import { legPoint } from './roads';
import { isFleet, marchStart, routeLegs } from './routeOrders';

// ---- pieces ----

/** the figure of an army: its largest unit type, ties in UNIT_TYPES order; infantry when the make-up is not known */
export function leadType(composition: Record<UnitType, number> | undefined, _units: number): UnitType {
  if (!composition) return 'infantry';
  let best: UnitType = 'infantry';
  let most = -1;
  for (const t of UNIT_TYPES)
    if (composition[t] > most) {
      best = t;
      most = composition[t];
    }
  return best;
}

/** the ship drawn for an army on the water: its own kind of warship, or the transport that carries it */
export const boatOf = (lead: UnitType): UnitType => (SEA_UNIT_TYPES.includes(lead) ? lead : 'ship');

/** the real time a march of so many game hours takes: "50 min", "16 h" */
export const etaLabel = (hours: number): string => inTime(hours);

/**
 * Hours of marching left on an army's whole planned route: every step counted at its own pace (a voyage at the ships' pace over the straight line, a track is half the road pace (a paved one the whole), mountain troops keep theirs, a river is half as long again unless engineers bridge it,
 * a railway doubles the road pace out of the army's own railway province), less what the first step has already covered.
 * Null when it is standing, or when its pace is not known (a distant army). Battles on the way are not predicted.
 */
export function hoursLeft(
  view: Pick<NationView, 'provinces'> & Partial<Pick<NationView, 'paved'>>,
  army: Pick<ArmyView, 'owner' | 'at' | 'path' | 'routes' | 'progressM' | 'speedM' | 'trackSpeedM' | 'bridged' | 'stopM' | 'composition' | 'hero'>,
): number | null {
  const speed = army.speedM;
  if (!army.path.length || speed === undefined) return null;
  // a march needs its pace (a fleet of ships alone has none, and none is needed for a voyage)
  if (!speed && army.path.some((_, i) => army.routes?.[i] !== 'sail')) return null;
  let steps = 0;
  let from = army.at;
  army.path.forEach((to, i) => {
    if (army.routes?.[i] === 'sail') {
      // a voyage: the straight line between the two centres at the ships' pace
      const length = sailKm(view.provinces[from].center, view.provinces[to].center) * 1000;
      const left = length - (i === 0 ? army.progressM : 0);
      if (left > 0) steps += Math.ceil(left / fleetSpeed(army.composition ?? noUnits(), army.hero, portSpeed(view.provinces[from], army.owner)));
      from = to;
      return;
    }
    const edge = view.provinces[from].neighbors.find((e) => e.to === to);
    const m = (edge?.km ?? 0) * 1000;
    // a river makes the step half as long again unless the army carries engineers enough to bridge it
    const length = edge?.river && !army.bridged ? Math.round((m * RIVER_STEP_PERCENT) / 100) : m;
    // a paved track is a road: road pace, and no railway
    const track = army.routes?.[i] === 'track' && !isPaved(view.paved, from, to);
    const onTrack = army.routes?.[i] === 'track';
    const here = view.provinces[from];
    const rail = !onTrack && here.owner === army.owner ? railPercent(here) : 100;
    const pace = track ? (army.trackSpeedM ?? Math.floor(speed / 2)) : Math.floor((speed * rail) / 100);
    const end = army.stopM !== undefined && i === army.path.length - 1 ? army.stopM : length;
    const left = end - (i === 0 ? army.progressM : 0);
    if (left > 0 && pace > 0) steps += Math.ceil(left / pace);
    from = to;
  });
  return steps / STEPS_PER_HOUR;
}

/** Everything the map needs of one army, from the viewer's side. Enemy and neutral armies get no goal and no time. */
export function armyMarker(view: NationView, a: ArmyView, ctx: { selected: boolean; canOrder: boolean }): ArmyMarker {
  const [x, y] = armyPoint(view, a);
  const owner = view.nations[a.owner];
  const side = sideOf(view.me, a.owner, owner?.relation ?? null);
  const friendly = side === 'self' || side === 'ally';
  const mine = a.owner === view.me;
  // one that stands and holds a road is not on its way anywhere
  const marching = a.path.length > 0 && !isHolding(a);
  const hours = friendly ? hoursLeft(view, a) : null;
  const m: ArmyMarker = {
    id: a.id,
    anchor: a.progressM <= 0 || !a.path.length ? a.at : undefined,
    x,
    y,
    color: owner?.color ?? '#888',
    units: a.units,
    size: a.size,
    side,
    inBattle: a.inBattle,
    lead: leadType(a.composition, a.units ?? 0),
    // an army on the water is drawn as a boat, whoever it is (a distant one too: the figure gives nothing away)
    boat: a.atSea === true,
    far: a.composition === undefined,
    title: armyTitle(mine, owner?.name, a.units, a.size, a.name ?? (a.composition?.hero && a.hero ? HERO_NAME[a.hero] : undefined)),
  };
  if (a.composition) {
    m.plate = UNIT_TYPES.filter((t) => a.composition![t] > 0).map((t): [UnitType, number] => [t, a.composition![t]]).sort((x, y) => y[1] - x[1]);
    m.power = armyPower(a.composition);
    const stars = Object.fromEntries(m.plate.map(([t]) => [t, rankOf(a.xp?.[t])]).filter(([, n]) => n));
    if (Object.keys(stars).length) m.stars = stars;
    if (a.hero) m.hero = a.hero;
  }
  if (a.pontoon && !a.atSea && marching) {
    // engineers cross a river on a pontoon bridge: it lies across the middle of the step
    const to = view.provinces[a.path[0]].center, from = view.provinces[a.at].center;
    m.pontoon = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  }
  // own field works under way (the view sends `work` only for own and allied armies; an ally's are not drawn)
  if (mine && a.work?.kind === 'dig') m.digging = Math.max(0, Math.min(1, 1 - (a.work.done - view.tick) / DIG_STEPS));
  if (marching) {
    const next = view.provinces[a.path[0]].center;
    m.marching = [next[0], next[1]];
  }
  if (friendly && marching) {
    m.legs = routeLegs(view, a);
    const end = view.provinces[a.path[a.path.length - 1]].center;
    const stop = m.legs.at(-1);
    m.goal = stop?.to !== undefined ? legPoint(stop.a, stop.b, stop.to, stop.track ? 'track' : 'road') : [end[0], end[1]];
    if (hours !== null) m.eta = etaLabel(hours);
  }
  if (mine && ctx.selected && marching) m.route = [[x, y], ...a.path.map((p) => view.provinces[p].center as [number, number])];
  // the next new step starts where the step under way ends (a step being walked cannot change its way)
  if (mine && ctx.canOrder && !a.inBattle && !isFleet(a)) m.movable = true;
  if (mine && ctx.selected && ctx.canOrder && !a.inBattle) m.orderFrom = marchStart(a).from;
  return m;
}

// ---- buildings and goods round a capital ----

/** Pieces and marks grow a little when the view is close (a province is then a couple of hundred pixels wide): 1 at 4 km/px and out, up to 1.35. */
export function closeBoost(kmPerPx: number): number {
  return Math.max(1, Math.min(1.35, 1 + (4 - kmPerPx) * 0.12));
}

/** sprite sizes on screen, px */
export const PIECE_PX = 48;
export const BUILDING_PX = 26;

export interface SlotBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// One piece (figure, badge, tags) takes a cell this wide; its figure is PIECE_PX wide, the tags above it are wider.
// ArmyPieces draws from these same constants, so the layout below is what is on screen.
export const BADGE_TOP_GAP = 11; // the badge's top is this far above the figure's top
export const BADGE_H = 18;
export const ETA_H = 13;
export const ETA_MAX_W = 58; // "under 1 h"
export const SPLIT_H = 12;
export const CELL_W = ETA_MAX_W + 2;
/** badge width for a label of `len` characters */
export const badgeWidth = (len: number): number => Math.max(20, 11 + len * 7.5);
/** the tag column above a figure: badge, then the eta tag */
const PIECE_TOP = PIECE_PX + BADGE_TOP_GAP + BADGE_H + 3 + ETA_H + 2 + SPLIT_H;

/** the capital's name, just under its anchor; it can be long, so it is wide */
export const nameBox = (c: [number, number]): SlotBox => ({ x0: c[0] - 70, x1: c[0] + 70, y0: c[1] + 4, y1: c[1] + 32 });

/** x of army piece `i` of `n` standing on one anchor, in px from the anchor: a row, one cell each */
export const pieceX = (i: number, n: number): number => (i - (n - 1) / 2) * CELL_W;

/** where the army pieces standing on an anchor are, one box each */
export function pieceBoxes(center: [number, number], n: number): SlotBox[] {
  return Array.from({ length: n }, (_, i) => {
    const x = center[0] + pieceX(i, n);
    return { x0: x - CELL_W / 2, x1: x + CELL_W / 2, y0: center[1] - PIECE_TOP, y1: center[1] + 2 };
  });
}

/** the most room a goods icon takes (goods mode draws it largest) */
export const GOODS_SLOT_PX = 26;
const GAP = 4;
const ROW_Y = 2;

export interface Slots {
  goods: [number, number];
  buildings: [number, number][];
  construction?: [number, number];
  /** the field works, in the next free slot */
  fieldworks?: [number, number];
}

/** the buildings that stand in the row: the harbour stands at the quay by the capital instead, and a farm or mine is told by the goods beside it */
export const rowBuildings = (buildings: readonly Building[]): Building[] => buildings.filter((b) => b !== 'harbour' && b !== 'works');

/**
 * Where the goods icon, the finished buildings and a building under construction stand round an anchor, as feet positions,
 * clear of the row of `armies` pieces standing on it and of the name below it. `center` is the anchor in the same unit as
 * the result (the layers pass [0, 0] and scale by the screen size).
 */
export function markSlots(center: [number, number], buildings: Building[], hasConstruction: boolean, armies = 1, hasFieldworks = false): Slots {
  const half = (Math.max(1, armies) * CELL_W) / 2 + GAP;
  const at = (x: number): [number, number] => [center[0] + x, center[1] + ROW_Y];
  const right = (k: number) => half + BUILDING_PX / 2 + k * (BUILDING_PX + GAP);
  const left = (k: number) => -(half + GOODS_SLOT_PX + GAP + BUILDING_PX / 2 + k * (BUILDING_PX + GAP));
  const order = [right(0), right(1), left(0), left(1), right(2), left(2)];
  const out: Slots = { goods: at(-(half + GOODS_SLOT_PX / 2)), buildings: rowBuildings(buildings).slice(0, 4).map((_, i) => at(order[i])) };
  if (hasConstruction) out.construction = at(order[out.buildings.length]);
  if (hasFieldworks) out.fieldworks = at(order[out.buildings.length + (hasConstruction ? 1 : 0)]);
  return out;
}

/**
 * Where the goods icon stands on screen, in px from the anchor, its feet at (x, y): `basePx` is its size at full scale, `shrink` (below 1 when the
 * province is small on screen) makes it smaller, `close` is the close-up boost the pieces share. Its right edge sits at the left edge of the row of
 * `armies` pieces whatever its size, so a shrunken icon never lands under a piece (it used to move in with its own scale).
 */
export function goodsPlacement(armies: number, basePx: number, shrink: number, close: number): { x: number; y: number; px: number } {
  const px = basePx * shrink * close;
  const half = ((Math.max(1, armies) * CELL_W) / 2 + GAP) * close;
  return { x: -(half + px / 2), y: ROW_Y * close, px };
}

/** the boxes the slots occupy (a sprite stands on its bottom edge), for checking they do not collide */
export function slotBoxes(s: Slots, goodsPx = GOODS_SLOT_PX): SlotBox[] {
  const box = ([x, y]: [number, number], px: number): SlotBox => ({ x0: x - px / 2, x1: x + px / 2, y0: y - px, y1: y });
  return [box(s.goods, goodsPx), ...s.buildings.map((b) => box(b, BUILDING_PX)), ...(s.construction ? [box(s.construction, BUILDING_PX)] : []), ...(s.fieldworks ? [box(s.fieldworks, BUILDING_PX)] : [])];
}

/** What each zoom level draws by a capital: goods as sprites, as dots far out, or not at all; buildings or not. */
export function marksVisible(kmPerPx: number, mode: MapMode): { goods: 'sprite' | 'dot' | null; buildings: boolean } {
  const goods = mode === 'goods' ? (kmPerPx <= 12 ? 'sprite' : kmPerPx <= 120 ? 'dot' : null) : kmPerPx <= 3.4 ? 'sprite' : null;
  return { goods, buildings: kmPerPx <= 2.6 };
}

/** more goods icons than this in view and they are drawn as dots: the default goods view of a big country would be 500 sprites */
export const GOODS_SPRITES_MAX = 120;

export function goodsDrawKind(kind: 'sprite' | 'dot' | null, inView: number): 'sprite' | 'dot' | null {
  return kind === 'sprite' && inView > GOODS_SPRITES_MAX ? 'dot' : kind;
}

// ---- what a province shows ----

export interface ProvinceMark {
  id: number;
  x: number;
  y: number;
  resource: Resource;
  buildings: Building[];
  /** the building under way (the owner sees it) and how far it has come, 0..1 */
  construction?: { building: Building; progress: number };
  /** percent more goods an owned province makes with its buildings */
  bonus: number;
  /** what an own province gives of its good, as it is written: "+25/h" */
  gives?: string;
  /** a special place, which everyone knows of */
  place?: PlaceKind;
  /** the province is dug in (the viewer sees it only where it sees the province) */
  fieldworks: boolean;
}

const gives = (view: NationView, p: ProvinceView, region: number): string => `+${rate(dailyYield({ ...p, morale: p.morale ?? 0 }, region, view.factoryBonus, dayPercent(view.today, p), view.mood)[0])}${rateUnit()}`;

/** what every province shows besides its name: its goods, and the buildings the viewer may see */
export function provinceMarks(view: NationView): ProvinceMark[] {
  const regions = regionBonuses(view.provinces);
  return view.provinces.map((p) => {
    const c = p.construction;
    return {
      id: p.id,
      x: p.center[0],
      y: p.center[1],
      resource: p.resource,
      buildings: p.buildings,
      construction: c ? { building: c.building, progress: Math.max(0, Math.min(1, 1 - (c.done - view.tick) / workSteps(p, c.building, undefined, view.perks?.faster))) } : undefined,
      bonus: p.owner === view.me ? goodsPercent(p) : 0,
      ...(p.owner === view.me && p.morale !== null ? { gives: gives(view, p, regions[p.id]) } : {}),
      fieldworks: p.fieldworks === true,
      ...(p.place && !p.out ? { place: p.place } : {}),
    };
  });
}

/** changes when what the map draws on provinces changes (progress in eighths), so a step that built nothing redraws nothing */
export function provinceMarksKey(view: NationView): string {
  let k = '';
  const regions = regionBonuses(view.provinces);
  for (const p of view.provinces) {
    const c = p.construction;
    k += `${p.owner === view.me ? 1 : 0}${p.fieldworks ? 'w' : ''}${p.buildings.join(',')}${p.owner === view.me ? `${goodsPercent(p)}/${gives(view, p, regions[p.id])}` : ''}${c ? `+${c.building}${Math.floor((1 - (c.done - view.tick) / workSteps(p, c.building, undefined, view.perks?.faster)) * 8)}` : ''}|`;
  }
  return k;
}

/** a drone or planes in the air: what is drawn, where it is now and where it points */
export interface FlightMark {
  x: number;
  y: number;
  kind: 'drone' | PlaneType;
  /** degrees clockwise from right */
  angle: number;
  mine: boolean;
}

export function flightMarks(view: NationView): FlightMark[] {
  return view.flights.map((f) => {
    const [ax, ay] = view.provinces[f.from].center, [bx, by] = view.provinces[f.target].center;
    const t = Math.max(0, Math.min(1, (view.tick - f.left) / Math.max(1, f.done - f.left)));
    // the heaviest kind stands for a mixed flight
    const kind = f.planes ? ([...PLANE_TYPES].reverse().find((k) => f.planes![k]) ?? 'scout') : 'drone';
    return { kind, x: ax + (bx - ax) * t, y: ay + (by - ay) * t, angle: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI, mine: f.owner === view.me };
  });
}
