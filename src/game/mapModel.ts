import type { HeroId } from '../sim/types';
import pc from 'polygon-clipping';
import type { ArmySize } from '../sim';
import type { UnitType } from '../sim/types';
import type { Polygon, World } from '../world/world';
import type { Leg } from './map/routeOrders';
import type { Side } from './map/relations';

// the nation colours live with the world setup, so a game and its map agree
export { NATION_PALETTE, colorNations as nationColors } from '../sim/worldSetup';

/** One SVG path for one or more polygons (outer ring and holes); rings are closed with Z. */
export function svgPath(shape: Polygon[]): string {
  let d = '';
  for (const poly of shape)
    for (const ring of poly) {
      const n = ring.length - (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? 1 : 0);
      for (let i = 0; i < n; i++) d += (i ? 'L' : 'M') + ring[i][0] + ' ' + ring[i][1];
      d += 'Z';
    }
  return d;
}

/** The outline of a set of provinces: their union, for drawing a nation's border after conquests. */
export function outlineOf(world: World, provinces: number[]): Polygon[] {
  if (!provinces.length) return [];
  const shapes = provinces.map((id) => world.provinces[id].shape as pc.MultiPolygon);
  return pc.union(shapes[0], ...shapes.slice(1)) as Polygon[];
}

export interface MapLabel {
  x: number;
  y: number;
  /** font size in km */
  size: number;
  text: string;
  /** degrees, clockwise on screen; 0 = horizontal */
  angle?: number;
}

/**
 * Which labels to show: those at least minPx tall on screen, biggest first, skipping any that would overlap
 * one already shown. Overlap does not depend on zoom (everything scales together), only the size cut does.
 */
export function visibleLabels(labels: MapLabel[], pxPerKm: number, minPx: number): Set<number> {
  const order = labels.map((_, i) => i).filter((i) => labels[i].size * pxPerKm >= minPx);
  order.sort((a, b) => labels[b].size - labels[a].size || a - b);
  const boxes: [number, number, number, number][] = [];
  const shown = new Set<number>();
  for (const i of order) {
    const l = labels[i];
    const hw = (l.text.length * l.size * 0.95) / 2, hh = l.size * 0.6;
    const a = ((l.angle ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const w = hw * c + hh * s, h = hw * s + hh * c;
    const box: [number, number, number, number] = [l.x - w, l.y - h, l.x + w, l.y + h];
    if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    boxes.push(box);
    shown.add(i);
  }
  return shown;
}

export interface Axis {
  x: number;
  y: number;
  /** degrees in (-90, 90]: the name never reads upside down */
  angle: number;
  /** extent along the axis, km */
  length: number;
  /** extent across it, km */
  width: number;
  /** spread (standard deviation) along and across the axis */
  sdMajor: number;
  sdMinor: number;
}

/** The weighted centre and long axis of a set of points (principal component), for laying a name along a country. */
export function labelAxis(points: { x: number; y: number; w: number }[]): Axis {
  const W = points.reduce((s, p) => s + p.w, 0) || 1;
  const x = points.reduce((s, p) => s + p.x * p.w, 0) / W;
  const y = points.reduce((s, p) => s + p.y * p.w, 0) / W;
  let xx = 0, yy = 0, xy = 0;
  for (const p of points) {
    const dx = p.x - x, dy = p.y - y;
    xx += p.w * dx * dx;
    yy += p.w * dy * dy;
    xy += p.w * dx * dy;
  }
  let angle = xx === 0 && yy === 0 ? 0 : (0.5 * Math.atan2(2 * xy, xx - yy) * 180) / Math.PI;
  if (angle <= -90) angle += 180;
  if (angle > 90) angle -= 180;
  const r = (angle * Math.PI) / 180, ux = Math.cos(r), uy = Math.sin(r);
  let lo = 0, hi = 0, wlo = 0, whi = 0;
  for (const p of points) {
    const along = (p.x - x) * ux + (p.y - y) * uy, across = -(p.x - x) * uy + (p.y - y) * ux;
    lo = Math.min(lo, along); hi = Math.max(hi, along);
    wlo = Math.min(wlo, across); whi = Math.max(whi, across);
  }
  const tr = xx + yy, det = xx * yy - xy * xy, disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  return {
    x, y, angle, length: hi - lo, width: whi - wlo,
    sdMajor: Math.sqrt(Math.max(0, tr / 2 + disc) / W),
    sdMinor: Math.sqrt(Math.max(0, tr / 2 - disc) / W),
  };
}

/** Points on a grid of the given step that lie inside the shapes (even-odd over all rings, so holes stay empty). */
export function interiorPoints(shapes: Polygon[], step: number): { x: number; y: number; w: number }[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of shapes) for (const [x, y] of poly[0]) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
  const out: { x: number; y: number; w: number }[] = [];
  for (let y = y0 + step / 2; y < y1; y += step)
    for (let x = x0 + step / 2; x < x1; x += step) {
      if (insideShapes(shapes, x, y)) out.push({ x, y, w: 1 });
    }
  return out;
}

/** Even-odd test over all rings of the shapes. */
export function insideShapes(shapes: Polygon[], x: number, y: number): boolean {
  let inside = false;
  for (const poly of shapes)
    for (const r of poly)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++)
        if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  return inside;
}

/** One army as the map draws it: a piece standing at (x, y), in map km. Built by `armyMarker` (map/marks.ts). */
export interface ArmyMarker {
  id: number;
  x: number;
  y: number;
  /** the owner's colour: the thin edge of the badge */
  color: string;
  units?: number;
  /** rough size, for a distant army whose units are not known */
  size?: ArmySize;
  /** how it stands to the viewer: colours the number badge */
  side: Side;
  inBattle: boolean;
  /** the province it stands on (or has not yet left): pieces there share a row and leave room for its marks */
  anchor?: number;
  /** the figure: its largest unit type */
  lead: UnitType;
  /** one of several armies chosen at once */
  chosen?: true;
  /** what it is made of, most first, and its strength; missing for a distant army */
  plate?: [UnitType, number][];
  /** the stars of each kind of unit that has any, 1–4 */
  stars?: Partial<Record<UnitType, number>>;
  power?: number;
  /** the hero with it, drawn beside it */
  hero?: HeroId;
  /** a distant army: the grey unknown figure and a size band */
  far: boolean;
  /** it is on the water: the ship figure, also for a distant army */
  boat: boolean;
  /** engineers are bridging a river: the crossing point to draw a pontoon at, map km */
  pontoon?: [number, number];
  /** own engineers digging in: how far the work has come, 0–1 */
  digging?: number;
  /** the centre of the next province on its way: the arrow points there (everyone's armies) */
  marching?: [number, number];
  /** own and allied armies only: where the march ends, and the time left ("5 h") */
  goal?: [number, number];
  eta?: string;
  /** for the selected army: the road ahead, from where it is now */
  route?: [number, number][];
  /** the road ahead step by step, so track steps can be drawn dashed (own and allied marching armies) */
  legs?: Leg[];
  /** the province its next new step starts from: set only when the army can be given a march order now */
  orderFrom?: number;
  /** own, and may be given orders: it can be dragged */
  movable?: true;
  title: string;
  /** it stands for so many armies of one country that lie too close to be told apart from here: a click comes closer */
  gathered?: number;
  /** it stands for these armies, which are at one place or on one way together: a click chooses them all */
  stack?: number[];
}
