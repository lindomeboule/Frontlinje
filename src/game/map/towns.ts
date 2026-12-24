// Towns and capitals as map data: where they stand, what they are called, the shape of their mark and where their names fit.
// Pure: TownLayer draws what this returns. `capitalMark` is the only place that knows what a town looks like on the map,
// so the drawing can be swapped for another picture without touching the layer.
import { nextU32 } from '../../sim/rng';
import { capitalNamesShown, markPx } from './lod';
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
    if (wn.capital !== undefined) return wn.capital;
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

export type MarkKind = 'nationCapital' | 'capital' | 'town';

/**
 * What the map must show at a place: where, what, whether it has a quay, and how big on screen (pixels).
 * How it looks is the renderer's business (TownLayer draws it in vector today; a sprite or canvas renderer can take the same
 * descriptors), so nothing here knows a shape or a colour.
 */
export interface Mark {
  x: number;
  y: number;
  kind: MarkKind;
  /** what stands at the water's edge by the capital: a quay on a coast, a harbour where one has been built */
  quay: 'quay' | 'harbour' | null;
  /** screen pixels, whatever the zoom */
  size: number;
}

/** a small town's size on screen, px */
export const TOWN_PX = 5;

/** the descriptor of one town; a town has no quay */
export function capitalMark(kind: MarkKind, x: number, y: number, coastal: boolean, size: number, harbour = false): Mark {
  return { x, y, kind, quay: kind === 'town' ? null : harbour ? 'harbour' : coastal ? 'quay' : null, size };
}

export interface PlacedMark extends Mark {
  /** the province it belongs to */
  id: number;
}

/**
 * Every capital of the world (and, when asked, its two small towns) as descriptors, sized for `kmPerPx`.
 * `only` limits it to provinces in view. `harbours` are the provinces with a harbour the viewer can see: it stands in the quay's place.
 */
export function describeMarks(
  world: World,
  nationCaps: ReadonlySet<number>,
  coastal: ReadonlySet<number>,
  kmPerPx: number,
  only?: (p: WorldProvince) => boolean,
  withTowns = false,
  harbours?: ReadonlySet<number>,
): PlacedMark[] {
  const out: PlacedMark[] = [];
  for (const p of world.provinces) {
    if (only && !only(p)) continue;
    const nat = nationCaps.has(p.id);
    out.push({ id: p.id, ...capitalMark(nat ? 'nationCapital' : 'capital', p.center[0], p.center[1], coastal.has(p.id), markPx(kmPerPx, nat), harbours?.has(p.id) === true) });
    if (withTowns) for (const [tx, ty] of townsOf(p)) out.push({ id: p.id, ...capitalMark('town', tx, ty, false, TOWN_PX) });
  }
  return out;
}

// ---- names ----

/** a name whole, or nothing when it does not fit in `room` characters: a name is never cut short */
export function fitName(text: string, room: number): string {
  return text.length <= room ? text : '';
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
export interface NameBox { x0: number; x1: number; y0: number; y1: number }
/** `blocked`: what stands on the map (armies): a name it would hide moves a line down, or beside its place, if there is room. */
export function layoutNames<T extends NameItem>(items: T[], kmPerPx: number, fontPx: number, blocked: readonly NameBox[] = []): T[] {
  const sorted = [...items].sort((a, b) => a.rank - b.rank || a.id - b.id);
  const placed: NameBox[] = [];
  const on = (r: NameBox, q: NameBox) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0;
  const out: T[] = [];
  for (const it of sorted) {
    const f = it.px ?? fontPx;
    const h = f * 1.15 * kmPerPx;
    const w = it.text.length * f * 0.52 * kmPerPx;
    const at = (dx: number, dy: number): NameBox => ({ x0: it.x + dx - w / 2, x1: it.x + dx + w / 2, y0: it.y + dy - h / 2, y1: it.y + dy + h / 2 });
    const beside = w / 2 + 14 * kmPerPx;
    let [dx, dy] = [0, 0];
    if (blocked.some((q) => on(at(0, 0), q))) [dx, dy] = [[0, h], [beside, -h * 0.9], [-beside, -h * 0.9], [beside, h * 0.6], [-beside, h * 0.6]].find(([x, y]) => !blocked.some((q) => on(at(x, y), q)) && !placed.some((q) => on(at(x, y), q))) ?? [0, 0];
    const r = at(dx, dy);
    if (placed.some((q) => on(r, q))) continue;
    placed.push(r);
    out.push(dx || dy ? { ...it, x: it.x + dx, y: it.y + dy } : it);
  }
  return out;
}

/**
 * The name to write by a capital at this zoom, or '' for none. A name stands whole or not at all: it is shown when it fits the room
 * its province gives it (a nation's capital always has room for 18 letters), never cut short. Nothing before middle zoom.
 */
export function capitalName(name: string, nation: boolean, provincePx: number, kmPerPx: number): string {
  if (!capitalNamesShown(kmPerPx)) return '';
  const fontPx = kmPerPx <= 3.2 ? 12 : 10.5;
  let room = Math.min(nation ? 26 : 22, Math.floor((provincePx * 1.6) / (fontPx * 0.52)));
  if (nation) room = Math.max(room, 18);
  return fitName(name, room);
}
