import pc from 'polygon-clipping';
import type { Polygon, World } from '../world/world';

/** Muted, earthy nation colours: olive, ochre, wine, slate blue and their kin. */
export const NATION_PALETTE = [
  '#6f7b45', // olive
  '#b48a3e', // ochre
  '#7c3530', // wine
  '#536a7e', // slate blue
  '#8c5c3b', // sienna
  '#859066', // sage
  '#6d4c5f', // plum
  '#a67b4f', // tan
  '#4f6b5a', // pine
  '#9a6a6a', // dusty rose
] as const;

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

/**
 * A colour per nation such that nations sharing a land border differ. Greedy, most-connected first,
 * starting each nation at a different place in the palette so the map does not run to one colour.
 */
export function nationColors(world: World): string[] {
  const n = world.nations.length;
  const around: Set<number>[] = world.nations.map(() => new Set());
  for (const p of world.provinces)
    for (const l of p.links) {
      const other = world.provinces[l.to].nation;
      if (other !== p.nation && !l.sea) around[p.nation].add(other);
    }
  const order = [...Array(n).keys()].sort((a, b) => around[b].size - around[a].size || a - b);
  const color = new Array<number>(n).fill(-1);
  for (const id of order) {
    const taken = new Set([...around[id]].map((o) => color[o]));
    for (let k = 0; k < NATION_PALETTE.length; k++) {
      const c = (id * 3 + k) % NATION_PALETTE.length;
      if (!taken.has(c)) {
        color[id] = c;
        break;
      }
    }
    if (color[id] === -1) color[id] = id % NATION_PALETTE.length;
  }
  return color.map((c) => NATION_PALETTE[c]);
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
