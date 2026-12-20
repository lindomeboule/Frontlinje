// Towns and capitals as map data: where they stand, what they are called, the shape of their mark and where their names fit.
// Pure: TownLayer draws what this returns. `capitalMark` is the only place that knows what a town looks like on the map,
// so the drawing can be swapped for another picture without touching the layer.
import { nextU32 } from '../../sim/rng';
import { makeNames } from '../../sim/names';
import type { Polygon, World, WorldProvince } from '../../world/world';

type P = [number, number];

// ---- where towns stand ----

function ringArea(r: number[][]): number {
  let v = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) v += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(v) / 2;
}

/** the biggest piece of a province's land: its towns stand there, not on a far island */
export function mainlandOf(shape: Polygon[]): Polygon {
  return shape.reduce((a, b) => (ringArea(b[0]) > ringArea(a[0]) ? b : a));
}

function inRing(ring: number[][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inside(poly: number[][][], x: number, y: number): boolean {
  if (!inRing(poly[0], x, y)) return false;
  for (let h = 1; h < poly.length; h++) if (inRing(poly[h], x, y)) return false;
  return true;
}

/** the middle of the widest stretch of land along a horizontal line: always inside (holes aside) */
function spanMiddle(poly: number[][][], y: number): P | null {
  const xs: number[] = [];
  for (const ring of poly)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
    }
  xs.sort((a, b) => a - b);
  let best: P | null = null, width = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const mid = (xs[i] + xs[i + 1]) / 2;
    if (xs[i + 1] - xs[i] > width && inside(poly, mid, y)) (best = [mid, y]), (width = xs[i + 1] - xs[i]);
  }
  return best;
}

/**
 * Two town sites inside a province, away from its capital and each other. Seeded by the province id,
 * so the same province gets the same towns in every match.
 */
export function townSpots(province: { polygon: number[][][]; center: [number, number]; id: number }): P[] {
  const poly = province.polygon;
  const ring = poly[0];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of ring) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  const w = x1 - x0, h = y1 - y0;
  const rng = { rng: (Math.imul(province.id + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0 };
  const rand = () => nextU32(rng) / 4294967296;
  const size = Math.min(w, h) || Math.max(w, h) || 1;
  const out: P[] = [];
  const far = (p: P, d: number) => Math.hypot(p[0] - province.center[0], p[1] - province.center[1]) >= d && out.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= d);
  // random sites first, then closer together if the province is too narrow for them
  for (const share of [0.3, 0.18, 0.08, 0]) {
    for (let tries = 0; tries < 80 && out.length < 2; tries++) {
      const p: P = [x0 + rand() * w, y0 + rand() * h];
      if (inside(poly, p[0], p[1]) && far(p, size * share)) out.push(p);
    }
    if (out.length >= 2) break;
  }
  // a sliver: take the middle of its land along a line
  for (let i = 0; out.length < 2 && i < 40; i++) {
    const p = spanMiddle(poly, y0 + (h * (i + 0.5)) / 40);
    if (p && !out.some((q) => q[0] === p[0] && q[1] === p[1])) out.push(p);
  }
  while (out.length < 2) out.push(out[0] ?? [ring[0][0], ring[0][1]]);
  return out.map(([x, y]) => [Math.round(x), Math.round(y)] as P).map((p, i) => (inside(poly, p[0], p[1]) ? p : out[i]));
}

const townCache = new Map<number, P[]>();
/** the towns of a world province (cached: they never change) */
export function townsOf(p: WorldProvince): P[] {
  let t = townCache.get(p.id);
  if (!t) {
    t = townSpots({ polygon: mainlandOf(p.shape), center: p.center, id: p.id });
    townCache.set(p.id, t);
  }
  return t;
}

const nameCache = new Map<number, string[]>();
/** two invented town names for a province, the same every time */
export function townNames(province: number): string[] {
  let n = nameCache.get(province);
  if (!n) {
    n = makeNames({ rng: (Math.imul(province + 1, 0x85ebca6b) ^ 0x27d4eb2f) >>> 0 }, 2);
    nameCache.set(province, n);
  }
  return n;
}

// ---- which provinces hold what ----

/** The capital province of each nation at the start: nearest the middle of its land, weighted by area (as the game sets it up). */
export function nationCapitals(world: World): number[] {
  return world.nations.map((wn) => {
    const own = wn.provinces.map((p) => world.provinces[p]);
    const area = own.reduce((s, p) => s + p.areaKm2, 0) || 1;
    const cx = own.reduce((s, p) => s + p.center[0] * p.areaKm2, 0) / area;
    const cy = own.reduce((s, p) => s + p.center[1] * p.areaKm2, 0) / area;
    return own.reduce((a, b) => (Math.hypot(b.center[0] - cx, b.center[1] - cy) < Math.hypot(a.center[0] - cx, a.center[1] - cy) ? b : a)).id;
  });
}

const coastCache = new WeakMap<World, Set<number>>();
/** provinces by the sea (the game's own rule for its coast terrain): their capitals get a quay */
export function coastalProvinces(world: World): ReadonlySet<number> {
  let c = coastCache.get(world);
  if (c) return c;
  const line = new Set<string>();
  for (const poly of world.land) for (const [x, y] of poly[0]) line.add(`${x},${y}`);
  c = new Set<number>();
  for (const wp of world.provinces) {
    let on = 0;
    for (const poly of wp.shape) for (const [x, y] of poly[0]) if (line.has(`${x},${y}`)) on++;
    if (on >= 2 || wp.links.some((l) => l.sea)) c.add(wp.id);
  }
  coastCache.set(world, c);
  return c;
}

// ---- the mark ----

export type MarkKind = 'province' | 'nation' | 'town';
export interface Mark {
  /** walls: paper fill, ink line */
  body: string;
  /** roofs and pennant */
  roof: string;
  /** a small jetty; empty when the town is not by the sea */
  quay: string;
}

/**
 * The map symbol of a town, `s` km wide, centred on (x, y). A province capital is a small walled town with a tower,
 * a nation's capital a bigger one with a keep and a flag, a town a single roof.
 */
export function capitalMark(kind: MarkKind, x: number, y: number, s: number, coastal: boolean): Mark {
  const pt = (u: number, v: number) => `${Math.round((x + u * s) * 10) / 10} ${Math.round((y + (v + 0.15) * s) * 10) / 10}`;
  const poly = (...c: [number, number][]) => 'M' + c.map(([u, v]) => pt(u, v)).join('L') + 'Z';
  let body = '', roof = '';
  if (kind === 'town') {
    body = poly([-0.3, 0.3], [-0.3, -0.05], [0.3, -0.05], [0.3, 0.3]);
    roof = poly([-0.4, -0.05], [0, -0.45], [0.4, -0.05]);
  } else if (kind === 'province') {
    body = poly([-0.5, 0.35], [-0.5, -0.1], [0.15, -0.1], [0.15, 0.35]) + poly([0.15, 0.35], [0.15, -0.35], [0.5, -0.35], [0.5, 0.35]);
    roof = poly([-0.58, -0.1], [-0.175, -0.45], [0.23, -0.1]) + poly([0.1, -0.35], [0.325, -0.65], [0.55, -0.35]);
  } else {
    body =
      poly([-0.55, 0.35], [-0.55, -0.05], [0.55, -0.05], [0.55, 0.35]) +
      poly([-0.55, -0.05], [-0.55, -0.4], [-0.25, -0.4], [-0.25, -0.05]) +
      poly([0.25, -0.05], [0.25, -0.4], [0.55, -0.4], [0.55, -0.05]) +
      poly([-0.18, -0.05], [-0.18, -0.5], [0.18, -0.5], [0.18, -0.05]) +
      `M${pt(0, -0.5)}L${pt(0, -0.95)}`;
    roof =
      poly([-0.62, -0.4], [-0.4, -0.7], [-0.18, -0.4]) +
      poly([0.18, -0.4], [0.4, -0.7], [0.62, -0.4]) +
      poly([-0.24, -0.5], [0, -0.78], [0.24, -0.5]) +
      poly([0, -0.95], [0.32, -0.85], [0, -0.75]);
  }
  const quay = coastal && kind !== 'town' ? poly([-0.95, 0.5], [-0.35, 0.5], [-0.35, 0.62], [-0.95, 0.62]) + poly([-0.9, 0.62], [-0.9, 0.78], [-0.84, 0.78], [-0.84, 0.62]) : '';
  return { body, roof, quay };
}

export interface MarkPaths {
  body: string;
  roof: string;
  quay: string;
}
export interface Marks {
  province: MarkPaths;
  nation: MarkPaths;
  town: MarkPaths;
}

/** Every capital mark of the world as three groups of paths (province capitals, nation capitals, small towns). */
export function buildMarks(
  world: World,
  nationCaps: ReadonlySet<number>,
  coastal: ReadonlySet<number>,
  size: { province: number; nation: number; town: number },
  /** provinces to draw; all when absent */
  only?: (p: WorldProvince) => boolean,
  withTowns = false,
): Marks {
  const acc = { province: { body: '', roof: '', quay: '' }, nation: { body: '', roof: '', quay: '' }, town: { body: '', roof: '', quay: '' } };
  for (const p of world.provinces) {
    if (only && !only(p)) continue;
    const nat = nationCaps.has(p.id);
    const kind: MarkKind = nat ? 'nation' : 'province';
    const m = capitalMark(kind, p.center[0], p.center[1], size[kind], coastal.has(p.id) && size[kind] > 0);
    const g = acc[kind];
    g.body += m.body;
    g.roof += m.roof;
    g.quay += m.quay;
    if (withTowns)
      for (const [tx, ty] of townsOf(p)) {
        const t = capitalMark('town', tx, ty, size.town, false);
        acc.town.body += t.body;
        acc.town.roof += t.roof;
      }
  }
  return acc;
}

// ---- names ----

/** a name cut to `room` characters with an ellipsis; nothing when there is no room for a useful piece */
export function fitName(text: string, room: number): string {
  if (text.length <= room) return text;
  if (room < 4) return '';
  return text.slice(0, room - 1).trimEnd() + '…';
}

export interface NameItem {
  id: number;
  text: string;
  /** centre of the name, map km */
  x: number;
  y: number;
  /** lower ranks are placed first and win a clash */
  rank: number;
  /** its own letter size in screen pixels, when not the common one */
  px?: number;
}

/** Names that fit without lying on each other: best rank first, a name that would touch one already placed is left out. */
export function layoutNames<T extends NameItem>(items: T[], kmPerPx: number, fontPx: number): T[] {
  const sorted = [...items].sort((a, b) => a.rank - b.rank || a.id - b.id);
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const out: T[] = [];
  for (const it of sorted) {
    const f = it.px ?? fontPx;
    const h = f * 1.15 * kmPerPx;
    const w = it.text.length * f * 0.52 * kmPerPx;
    const r = { x0: it.x - w / 2, x1: it.x + w / 2, y0: it.y - h / 2, y1: it.y + h / 2 };
    if (placed.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0)) continue;
    placed.push(r);
    out.push(it);
  }
  return out;
}
