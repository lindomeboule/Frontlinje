// Plain geometry for the GPU map: triangles from polygon rings, the edges between provinces, points along lines. Pure.
import type { World } from '../../world/world';
import { insideShapes } from '../mapModel';

export type P = [number, number];

const cross = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const same = (a: P, b: P) => a[0] === b[0] && a[1] === b[1];

/** Ear clipping of one closed ring without holes (the world has none). Returns indices into the ring, three a triangle. */
export function triangulate(ring: P[]): number[] {
  let n = ring.length;
  if (n > 1 && same(ring[0], ring[n - 1])) n--;
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  const left = Array.from({ length: n }, (_, i) => (area > 0 ? i : n - 1 - i));
  const out: number[] = [];
  let i = 0, misses = 0;
  while (left.length > 3) {
    const m = left.length;
    const ia = left[(i + m - 1) % m], ib = left[i % m], ic = left[(i + 1) % m];
    const a = ring[ia], b = ring[ib], c = ring[ic];
    const turn = cross(a, b, c);
    const ear =
      turn > 0 &&
      !left.some((k) => {
        const p = ring[k];
        if (k === ia || k === ib || k === ic || same(p, a) || same(p, b) || same(p, c)) return false;
        return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
      });
    // a ring that touches itself can leave no clean ear: after a full turn take the corner anyway
    if (ear || turn === 0 || misses > m) {
      if (turn !== 0) out.push(ia, ib, ic);
      left.splice(i % m, 1);
      misses = 0;
    } else {
      i++;
      misses++;
    }
    i %= left.length;
  }
  if (left.length === 3) out.push(left[0], left[1], left[2]);
  return out;
}

/** minx, miny, maxx, maxy of every province, km */
export function boxesOf(world: World): Float64Array {
  const out = new Float64Array(world.provinces.length * 4);
  world.provinces.forEach((p, i) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const poly of p.shape)
      for (const [x, y] of poly[0]) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
    out.set([x0, y0, x1, y1], i * 4);
  });
  return out;
}

/** the province at a point of the map, or -1 at sea */
export function provinceAt(world: World, boxes: Float64Array, x: number, y: number): number {
  for (let i = 0; i < world.provinces.length; i++) {
    const k = i * 4;
    if (x >= boxes[k] && x <= boxes[k + 2] && y >= boxes[k + 1] && y <= boxes[k + 3] && insideShapes(world.provinces[i].shape, x, y)) return i;
  }
  return -1;
}

/** a hole in the land narrower than this on the whole is no lake: two countries drawn a little apart, km */
const LAKE_WIDTH_KM = 12;

/** The land's rings: true shores (the sea, great lakes), and the slivers left between countries whose borders do not quite meet. */
export function shoresOf(world: World): { shores: P[][]; slivers: P[][] } {
  const shores: P[][] = [], slivers: P[][] = [];
  for (const poly of world.land)
    poly.forEach((ring, i) => {
      let area = 0, around = 0;
      for (let k = 1; k < ring.length; k++) {
        area += ring[k - 1][0] * ring[k][1] - ring[k][0] * ring[k - 1][1];
        around += Math.hypot(ring[k][0] - ring[k - 1][0], ring[k][1] - ring[k - 1][1]);
      }
      (i > 0 && Math.abs(area) / around < LAKE_WIDTH_KM ? slivers : shores).push(ring);
    });
  return { shores, slivers };
}

/** a piece of a province's outline and the province on its other side (-1: the sea) */
export interface Edge {
  a: P;
  b: P;
  province: number;
  other: number;
}

/** an outline without a twin is looked at in pieces no longer than this, km: it can pass several neighbours */
const PIECE_KM = 40;
/** how far across the line the neighbour is looked for, km: the near one first */
const ACROSS_KM = [4, 9, 16];

/**
 * Every line between two provinces, and along the coast, with who is on either side: a national border is then a matter of comparing owners.
 * Provinces of one nation share their corners, so most lines are found twice. Between nations the corners do not always meet; there the
 * neighbour is looked up a little way across the line.
 */
export function borderEdges(world: World, boxes = boxesOf(world)): Edge[] {
  const key = (a: P, b: P) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`);
  const coast = new Set<string>();
  for (const ring of shoresOf(world).shores) for (let i = 1; i < ring.length; i++) coast.add(key(ring[i - 1], ring[i]));
  const seen = new Map<string, Edge>();
  for (const p of world.provinces)
    for (const poly of p.shape)
      for (const ring of poly)
        for (let i = 1; i < ring.length; i++) {
          if (same(ring[i - 1], ring[i])) continue;
          const k = key(ring[i - 1], ring[i]), twin = seen.get(k);
          if (twin) twin.other = p.id;
          else seen.set(k, { a: ring[i - 1], b: ring[i], province: p.id, other: -1 });
        }
  const out: Edge[] = [];
  for (const [k, e] of seen) {
    if (e.other >= 0 || coast.has(k)) {
      out.push(e);
      continue;
    }
    const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], len = Math.sqrt(dx * dx + dy * dy);
    const n = Math.ceil(len / PIECE_KM), nx = -dy / len, ny = dx / len;
    const at = (t: number): P => [e.a[0] + dx * t, e.a[1] + dy * t];
    for (let i = 0; i < n; i++) {
      const [mx, my] = at((i + 0.5) / n);
      const other = ACROSS_KM.flatMap((d) => [d, -d]).map((d) => provinceAt(world, boxes, mx + nx * d, my + ny * d)).find((q) => q >= 0 && q !== e.province) ?? -1;
      out.push({ a: at(i / n), b: at((i + 1) / n), province: e.province, other });
    }
  }
  return out;
}

/** adds a line as segments of seven numbers: ax, ay, bx, by, the length along the line at a (for dashes), and the two provinces it belongs to (-1: none) */
export function pushLine(out: number[], points: readonly (readonly [number, number])[], p = -1, q = -1): void {
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    out.push(a[0], a[1], b[0], b[1], run, p, q);
    run += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
}

/** points at even shares of a curve, from `from` (0–1) of the way on */
export function sample(at: (t: number) => P, steps: number, from = 0, to = 1): P[] {
  return Array.from({ length: steps + 1 }, (_, i) => at(from + ((to - from) * i) / steps));
}

/** distance from a point to a polyline */
export function distanceTo(points: readonly P[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], dx = points[i][0] - ax, dy = points[i][1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}
