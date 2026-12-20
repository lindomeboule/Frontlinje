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
    const w = (l.text.length * l.size * 0.95) / 2, h = l.size * 0.6;
    const box: [number, number, number, number] = [l.x - w, l.y - h, l.x + w, l.y + h];
    if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    boxes.push(box);
    shown.add(i);
  }
  return shown;
}
