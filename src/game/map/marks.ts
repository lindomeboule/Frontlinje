// What the map draws on and around a province, as pure data: the army pieces, and where buildings and goods stand.
// Sizes and offsets are in screen pixels (the layers keep them fixed at any zoom); only `armyMarker` and `provinceMarks` read a view.
import { BUILDING_STEPS, RAILWAY_SPEED, STEPS_PER_HOUR } from '../../sim/balance';
import { UNIT_TYPES, type Building, type Resource, type UnitType } from '../../sim/types';
import type { ArmyView, NationView } from '../../sim';
import type { ArmyMarker } from '../mapModel';
import { armyTitle } from '../screenText';
import { armyPoint } from '../text';
import { sideOf } from './relations';
import { marchStart, routeLegs } from './routeOrders';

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

/** "5 h", or "under 1 h" */
export function etaLabel(hours: number): string {
  return hours < 1 ? 'under 1 h' : `${Math.round(hours)} h`;
}

/**
 * Hours of marching left on an army's whole planned route: every step counted at its own pace (a track is half the road pace,
 * a railway doubles the road pace out of the army's own railway province), less what the first step has already covered.
 * Null when it is standing, or when its pace is not known (a distant army). Battles on the way are not predicted.
 */
export function hoursLeft(
  view: Pick<NationView, 'provinces'>,
  army: Pick<ArmyView, 'owner' | 'at' | 'path' | 'routes' | 'progressM' | 'speedM'>,
): number | null {
  const speed = army.speedM;
  if (!army.path.length || !speed) return null;
  let steps = 0;
  let from = army.at;
  army.path.forEach((to, i) => {
    const km = view.provinces[from].neighbors.find((e) => e.to === to)?.km ?? 0;
    const track = army.routes?.[i] === 'track';
    const here = view.provinces[from];
    const rail = !track && here.owner === army.owner && here.buildings.includes('railway') ? RAILWAY_SPEED : 1;
    const pace = track ? Math.floor(speed / 2) : speed * rail;
    const left = km * 1000 - (i === 0 ? army.progressM : 0);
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
  const marching = a.path.length > 0;
  const hours = friendly ? hoursLeft(view, a) : null;
  const m: ArmyMarker = {
    id: a.id,
    x,
    y,
    color: owner?.color ?? '#888',
    units: a.units,
    size: a.size,
    side,
    inBattle: a.inBattle,
    lead: leadType(a.composition, a.units ?? 0),
    far: a.composition === undefined,
    title: armyTitle(mine, owner?.name, a.units, a.size),
  };
  if (a.composition) m.split = a.composition;
  if (marching) {
    const next = view.provinces[a.path[0]].center;
    m.marching = [next[0], next[1]];
  }
  if (friendly && marching) {
    const end = view.provinces[a.path[a.path.length - 1]].center;
    m.goal = [end[0], end[1]];
    if (hours !== null) m.eta = etaLabel(hours);
    m.legs = routeLegs(view, a);
  }
  if (mine && ctx.selected && marching) m.route = [[x, y], ...a.path.map((p) => view.provinces[p].center as [number, number])];
  // the next new step starts where the step under way ends (a step being walked cannot change its way)
  if (mine && ctx.selected && ctx.canOrder && !a.inBattle) m.orderFrom = marchStart(a).from;
  return m;
}

// ---- buildings and goods round a capital ----

/** Pieces and marks grow a little when the view is close (a province is then a couple of hundred pixels wide): 1 at 4 km/px and out, up to 1.35. */
export function closeBoost(kmPerPx: number): number {
  return Math.max(1, Math.min(1.35, 1 + (4 - kmPerPx) * 0.12));
}

/** sprite sizes on screen, px */
export const PIECE_PX = 36;
export const BUILDING_PX = 26;

export interface SlotBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** where an army piece (figure, badge and its tags) stands over its anchor: feet on the anchor */
export const ARMY_BOX = (c: [number, number]): SlotBox => ({ x0: c[0] - 22, x1: c[0] + 22, y0: c[1] - PIECE_PX - 30, y1: c[1] + 4 });

/** the capital's name, just under its anchor; it can be long, so it is wide */
export const nameBox = (c: [number, number]): SlotBox => ({ x0: c[0] - 70, x1: c[0] + 70, y0: c[1] + 4, y1: c[1] + 32 });

/** the most room a goods icon takes (goods mode draws it largest) */
export const GOODS_SLOT_PX = 26;

// feet of each slot, as an offset from the anchor: a row beside the piece, clear of it and of the name below
const ROW_Y = 2;
const GOODS_AT: [number, number] = [-36, ROW_Y];
const SLOT_AT: [number, number][] = [[36, ROW_Y], [64, ROW_Y], [-64, ROW_Y], [-92, ROW_Y], [92, ROW_Y]];

export interface Slots {
  goods: [number, number];
  buildings: [number, number][];
  construction?: [number, number];
}

/**
 * Where the goods icon, the finished buildings and a building under construction stand round an anchor, as feet positions.
 * `center` is the anchor in the same unit as the result (the layers pass [0, 0] and scale by the screen size).
 * No slot touches the army piece standing on the anchor or the name below it.
 */
export function markSlots(center: [number, number], buildings: Building[], hasConstruction: boolean): Slots {
  const at = (o: [number, number]): [number, number] => [center[0] + o[0], center[1] + o[1]];
  const out: Slots = { goods: at(GOODS_AT), buildings: buildings.slice(0, 4).map((_, i) => at(SLOT_AT[i])) };
  if (hasConstruction) out.construction = at(SLOT_AT[out.buildings.length]);
  return out;
}

/** the boxes the slots occupy (a sprite stands on its bottom edge), for checking they do not collide */
export function slotBoxes(s: Slots, goodsPx = GOODS_SLOT_PX): SlotBox[] {
  const box = ([x, y]: [number, number], px: number): SlotBox => ({ x0: x - px / 2, x1: x + px / 2, y0: y - px, y1: y });
  return [box(s.goods, goodsPx), ...s.buildings.map((b) => box(b, BUILDING_PX)), ...(s.construction ? [box(s.construction, BUILDING_PX)] : [])];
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
  /** an owned province with a factory: its goods are worth more */
  factory: boolean;
}

/** what every province shows besides its name: its goods, and the buildings the viewer may see */
export function provinceMarks(view: NationView): ProvinceMark[] {
  return view.provinces.map((p) => {
    const c = p.construction;
    return {
      id: p.id,
      x: p.center[0],
      y: p.center[1],
      resource: p.resource,
      buildings: p.buildings,
      construction: c ? { building: c.building, progress: Math.max(0, Math.min(1, 1 - (c.done - view.tick) / BUILDING_STEPS[c.building])) } : undefined,
      factory: p.owner === view.me && p.buildings.includes('factory'),
    };
  });
}

/** changes when what the map draws on provinces changes (progress in eighths), so a step that built nothing redraws nothing */
export function provinceMarksKey(view: NationView): string {
  let k = '';
  for (const p of view.provinces) {
    const c = p.construction;
    k += `${p.owner === view.me ? 1 : 0}${p.buildings.join(',')}${c ? `+${c.building}${Math.floor((1 - (c.done - view.tick) / BUILDING_STEPS[c.building]) * 8)}` : ''}|`;
  }
  return k;
}
