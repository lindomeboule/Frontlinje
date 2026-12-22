// The still part of the map: sea, land fills, province and nation lines, and the terrain decoration, as a pure list of what to draw
// (`staticLayerSpec`) and a painter that draws it onto a canvas (`paintStatic`). The spec knows owners, colours, the mode and the terrain,
// and nothing about pan or zoom; the painter is told the view. The canvas is painted again when the spec changes (a conquest) and once a
// pan or zoom has settled; during one the browser only moves and scales the finished canvas.
import type { World } from '../../world/world';
import type { Terrain } from '../../sim/types';
import { grey, mix } from '../art/palette';
import { insideShapes } from '../mapModel';
import type { SpriteName } from '../art/sprites';
import { DECOR_THIN_ABOVE_KM_PER_PX, lodFor } from './lod';
import { riverPath, type Lines } from './roads';
import { nationFillOpacity, provinceFills, type MapMode, type Side } from './relations';

/** light blue-grey sea */
export const SEA_COLOR = '#a9c4cf';
/** the land under the fills: in goods mode the nation colours fade into it */
export const LAND_BASE = '#e7e4d8';
/** thin white lines between provinces, a darker line between nations, a soft edge along the coast */
export const PROVINCE_LINE = { color: '#ffffff', width: 1, alpha: 0.9 } as const;
export const NATION_LINE = { color: '#6a665c', width: 1.5 } as const;
export const COAST_LINE = { color: '#6f8d9a', width: 1.2 } as const;
/** a major river: a thin blue line, the same width on screen at any zoom, like the coast */
export const RIVER_STYLE = { color: '#5b8fb0', width: 1.3, alpha: 0.9 } as const;

/** today's nation colour, lightened and desaturated: flat pastel land */
export function landColor(c: string): string {
  return mix(mix(c, grey(c), 0.12), '#ffffff', 0.62);
}

export type DecorSprite = Extract<SpriteName, 'forest' | 'mountains' | 'hills'>;

/** roads and ties at middle zoom and closer; the whole world in view keeps one light line per road */
export const ROAD_DETAIL_BELOW_KM_PER_PX = 14;
export const ROAD_STYLE = {
  road: { color: '#8a8d8f', width: 1.1, worldWidth: 0.8, alpha: 0.95, worldAlpha: 0.55 },
  /** the cross-ties: a wide stroke cut into short stubs by a short dash pattern, laid over the road line */
  ties: { color: '#8a8d8f', width: 4, dash: [0.9, 4.6] as [number, number], alpha: 0.9 },
  track: { color: '#8f9193', width: 0.9, dash: [3.5, 3] as [number, number], alpha: 0.9 },
  sea: { color: '#7fa3b3', width: 1.2, dash: [7, 5] as [number, number], alpha: 0.85 },
} as const;

export type DrawOp =
  | { group: 'base'; kind: 'sea'; color: string }
  | { group: 'base'; kind: 'land'; color: string }
  | { group: 'base'; kind: 'fill'; province: number; color: string; alpha: number }
  | { group: 'base'; kind: 'provinceLines'; color: string; width: number; alpha: number }
  | { group: 'base'; kind: 'nationLines'; nations: number[]; color: string; width: number }
  | { group: 'base'; kind: 'coast'; color: string; width: number }
  /** the major rivers, one svg path (drawn after the fills, under the province lines) */
  | { group: 'base'; kind: 'river'; path: string }
  /** roads, tracks and sea links (see `roadLayerSpec`): `path` is an svg path of all of them */
  | { group: 'base'; kind: 'road' | 'sea'; path: string }
  | { group: 'roadDetail'; kind: 'ties' | 'track'; path: string }
  /** terrain decoration: a sprite standing with its feet at (x, y), `w` km wide */
  | { group: 'symbols'; kind: 'sprite'; sprite: DecorSprite; province: number; x: number; y: number; w: number };

export interface StaticSpec {
  drawOps: DrawOp[];
}

export interface StaticOptions {
  /** terrain of every province (from the match): without it there is no decoration */
  terrain?: readonly Terrain[];
  mode?: MapMode;
  /** how each nation stands to the viewer: the colours of friends & foes mode */
  sides?: readonly Side[];
}

// ---- terrain decoration ----

function rngOf(seed: number): () => number {
  let a = (seed * 2654435761 + 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TERRAIN_SEED: Record<Terrain, number> = { plain: 1, forest: 2, mountain: 3, coast: 4 };

type Sprite = Extract<DrawOp, { kind: 'sprite' }>;

function scatter(world: World, id: number, terrain: Terrain): Sprite[] {
  if (terrain === 'coast') return [];
  const p = world.provinces[id];
  const rnd = rngOf(id * 7919 + TERRAIN_SEED[terrain]);
  const w = Math.max(14, Math.min(60, Math.sqrt(p.areaKm2) * 0.26));
  const slots = p.areaKm2 / (w * w);
  const want: [DecorSprite, number][] =
    terrain === 'forest'
      ? [['forest', Math.max(2, Math.min(6, Math.round(slots * 0.2)))]]
      : terrain === 'mountain'
        ? [['mountains', Math.max(2, Math.min(5, Math.round(slots * 0.16)))], ['hills', Math.max(1, Math.min(3, Math.round(slots * 0.07)))]]
        : [['hills', rnd() < 0.4 ? Math.max(1, Math.min(2, Math.round(slots * 0.06))) : 0]];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of p.shape)
    for (const [x, y] of poly[0]) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  const out: Sprite[] = [];
  for (const [sprite, n] of want) {
    for (let k = 0; k < n; k++) {
      for (let tries = 0; tries < 40; tries++) {
        const size = w * (0.85 + rnd() * 0.35);
        const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
        // the whole sprite stands on this province, and leaves the capital's room clear
        if (!insideShapes(p.shape, x, y) || !insideShapes(p.shape, x - size * 0.4, y) || !insideShapes(p.shape, x + size * 0.4, y) || !insideShapes(p.shape, x, y - size * 0.6)) continue;
        if (Math.hypot(x - p.center[0], y - p.center[1]) < w * 1.2) continue;
        if (out.some((o) => Math.hypot(o.x - x, (o.y - y) * 1.3) < (o.w + size) * 0.45)) continue;
        out.push({ group: 'symbols', kind: 'sprite', sprite, province: id, x: Math.round(x), y: Math.round(y), w: Math.round(size) });
        break;
      }
    }
  }
  return out;
}

const decorCache = new WeakMap<World, { key: string; ops: Sprite[] }>();

/** the decoration of a whole world: it depends on the terrain only, so it is made once per match */
function decoration(world: World, terrain: readonly Terrain[]): Sprite[] {
  const key = terrain.map((t) => t[0]).join('');
  const hit = decorCache.get(world);
  if (hit && hit.key === key) return hit.ops;
  const ops: Sprite[] = [];
  for (const p of world.provinces) ops.push(...scatter(world, p.id, terrain[p.id] ?? 'coast'));
  // painter's order: the ones further down the map stand in front
  ops.sort((a, b) => a.y - b.y || a.x - b.x);
  decorCache.set(world, { key, ops });
  return ops;
}

// ---- the spec ----

export function staticLayerSpec(world: World, owners: readonly number[], colors: readonly string[], opts: StaticOptions = {}): StaticSpec {
  const mode = opts.mode ?? 'nations';
  const fills = provinceFills(mode, owners as number[], colors as string[], (opts.sides ?? []) as Side[]);
  const alpha = nationFillOpacity(mode);
  const ops: DrawOp[] = [
    { group: 'base', kind: 'sea', color: SEA_COLOR },
    { group: 'base', kind: 'land', color: LAND_BASE },
  ];
  for (const p of world.provinces) ops.push({ group: 'base', kind: 'fill', province: p.id, color: landColor(fills[p.id]), alpha });
  if (world.rivers?.length) ops.push({ group: 'base', kind: 'river', path: riverPath(world.rivers) });
  // goods mode fades the land so the icons stand out: no decoration to compete with them
  if (opts.terrain && mode !== 'goods') ops.push(...decoration(world, opts.terrain));
  const held = new Set<number>(owners);
  ops.push({ group: 'base', kind: 'provinceLines', ...PROVINCE_LINE });
  ops.push({ group: 'base', kind: 'nationLines', nations: [...held].sort((a, b) => a - b), color: NATION_LINE.color, width: NATION_LINE.width });
  ops.push({ group: 'base', kind: 'coast', ...COAST_LINE });
  return { drawOps: ops };
}

/**
 * The roads, tracks and sea links as their own layer (they change with the fog, the land with the owners): grey roads with cross-ties,
 * thin grey dashed tracks, dashed blue-grey sea links. Painted on a canvas like the land, so they cost nothing while the map moves.
 * Ties and tracks come in from middle zoom; far out only the roads show, lightly.
 */
export function roadLayerSpec(lines: Lines): StaticSpec {
  const ops: DrawOp[] = [];
  if (lines.sea) ops.push({ group: 'base', kind: 'sea', path: lines.sea });
  if (lines.roads) {
    ops.push({ group: 'base', kind: 'road', path: lines.roads });
    ops.push({ group: 'roadDetail', kind: 'ties', path: lines.roads });
  }
  if (lines.tracks) ops.push({ group: 'roadDetail', kind: 'track', path: lines.tracks });
  return { drawOps: ops };
}

/** what to draw at a zoom: the symbols are left out when the view is too far out for them (see `lodFor`), road detail when the whole world is in view */
export function opsForZoom(spec: StaticSpec, kmPerPx: number): DrawOp[] {
  const symbols = lodFor(kmPerPx).symbols;
  const detail = kmPerPx < ROAD_DETAIL_BELOW_KM_PER_PX;
  const thin = kmPerPx > DECOR_THIN_ABOVE_KM_PER_PX;
  return spec.drawOps.filter((o) => o.group === 'base' || (o.group === 'symbols' ? symbols && (!thin || decorKept(o)) : detail));
}

/** at middle zoom about every other decoration sprite stays: a fixed pick of the sprite's own place, so a repaint keeps the same ones */
function decorKept(o: Extract<DrawOp, { group: 'symbols' }>): boolean {
  return (((Math.imul(o.x, 73856093) ^ Math.imul(o.y, 19349663)) >>> 8) & 1) === 0;
}

// ---- the painter (browser) ----

export interface PaintEnv {
  /** canvas size, css px */
  width: number;
  height: number;
  dpr: number;
  /** css px per km, and where the map's origin falls on the canvas: px = scale * km + origin */
  scale: number;
  originX: number;
  originY: number;
  paths: {
    provinces: Path2D[];
    nations: Path2D[];
    land: Path2D;
    /** minx, miny, maxx, maxy of every province, km */
    boxes: Float64Array;
  };
  sprites: { 128: ReadonlyMap<SpriteName, ImageBitmap>; 256: ReadonlyMap<SpriteName, ImageBitmap> };
}

export function provinceBoxes(world: World): Float64Array {
  const b = new Float64Array(world.provinces.length * 4);
  world.provinces.forEach((p, i) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const poly of p.shape)
      for (const [x, y] of poly[0]) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
    b.set([x0, y0, x1, y1], i * 4);
  });
  return b;
}

const pathCache = new Map<string, Path2D>();
/** a canvas path for an svg path string, kept for the next repaint (the road strings are large) */
function pathOf(d: string): Path2D {
  let p = pathCache.get(d);
  if (!p) {
    if (pathCache.size >= 10) pathCache.delete(pathCache.keys().next().value as string);
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

export function paintStatic(ctx: CanvasRenderingContext2D, spec: StaticSpec, env: PaintEnv): void {
  const { width, height, dpr, scale: s, originX: ox, originY: oy } = env;
  const ops = opsForZoom(spec, 1 / s);
  const toMap = () => ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
  const toScreen = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const onScreen = (i: number) => {
    const b = env.paths.boxes;
    return s * b[i * 4 + 2] + ox >= 0 && s * b[i * 4] + ox <= width && s * b[i * 4 + 3] + oy >= 0 && s * b[i * 4 + 1] + oy <= height;
  };
  /** a line in screen px, whatever the zoom: width and dashes are divided by the scale */
  const line = (path: string, color: string, px: number, alpha: number, dash: readonly number[], cap: CanvasLineCap) => {
    toMap();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = px / s;
    ctx.lineCap = cap;
    ctx.setLineDash(dash.map((d) => d / s));
    ctx.stroke(pathOf(path));
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
  };
  toScreen();
  ctx.clearRect(0, 0, width, height);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const op of ops) {
    switch (op.kind) {
      case 'sea':
        if ('path' in op) {
          line(op.path, ROAD_STYLE.sea.color, ROAD_STYLE.sea.width, ROAD_STYLE.sea.alpha, ROAD_STYLE.sea.dash, 'round');
          break;
        }
        toScreen();
        ctx.globalAlpha = 1;
        ctx.fillStyle = op.color;
        ctx.fillRect(0, 0, width, height);
        break;
      case 'road': {
        const far = 1 / s >= ROAD_DETAIL_BELOW_KM_PER_PX;
        line(op.path, ROAD_STYLE.road.color, far ? ROAD_STYLE.road.worldWidth : ROAD_STYLE.road.width, far ? ROAD_STYLE.road.worldAlpha : ROAD_STYLE.road.alpha, [], 'round');
        break;
      }
      case 'ties':
        line(op.path, ROAD_STYLE.ties.color, ROAD_STYLE.ties.width, ROAD_STYLE.ties.alpha, ROAD_STYLE.ties.dash, 'butt');
        break;
      case 'track':
        line(op.path, ROAD_STYLE.track.color, ROAD_STYLE.track.width, ROAD_STYLE.track.alpha, ROAD_STYLE.track.dash, 'round');
        break;
      case 'river':
        line(op.path, RIVER_STYLE.color, RIVER_STYLE.width, RIVER_STYLE.alpha, [], 'round');
        break;
      case 'land':
        toMap();
        ctx.globalAlpha = 1;
        ctx.fillStyle = op.color;
        ctx.fill(env.paths.land);
        break;
      case 'fill':
        if (!onScreen(op.province)) break;
        toMap();
        ctx.globalAlpha = op.alpha;
        ctx.fillStyle = op.color;
        ctx.fill(env.paths.provinces[op.province]);
        break;
      case 'sprite': {
        const px = op.w * s;
        if (px < 5) break;
        const x = op.x * s + ox, y = op.y * s + oy;
        if (x + px < 0 || x - px > width || y < 0 || y - px > height) break;
        const img = env.sprites[px * dpr <= 128 ? 128 : 256].get(op.sprite);
        if (!img) break;
        toScreen();
        ctx.globalAlpha = 1;
        ctx.drawImage(img, x - px / 2, y - px, px, px);
        break;
      }
      case 'provinceLines':
        toMap();
        ctx.globalAlpha = op.alpha;
        ctx.strokeStyle = op.color;
        ctx.lineWidth = op.width / s;
        for (let i = 0; i < env.paths.provinces.length; i++) if (onScreen(i)) ctx.stroke(env.paths.provinces[i]);
        break;
      case 'nationLines':
        toMap();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = op.color;
        ctx.lineWidth = op.width / s;
        for (const n of op.nations) ctx.stroke(env.paths.nations[n]);
        break;
      case 'coast':
        toMap();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = op.color;
        ctx.lineWidth = op.width / s;
        ctx.stroke(env.paths.land);
        break;
    }
  }
  ctx.globalAlpha = 1;
  toScreen();
}

// ---- coverage of the canvas while the view moves ----

/** how a canvas was painted: css px per km and the map origin's place on the screen (margin not counted), and the margin round the screen */
export interface Painted {
  scale: number;
  bx: number;
  by: number;
  margin: number;
}
export interface View {
  scale: number;
  bx: number;
  by: number;
}

/** the canvas reaches half the screen's short side beyond each edge */
export const overscan = (w: number, h: number): number => Math.round(Math.min(w, h) * 0.5);

/** margin and pixel ratio for a screen, keeping the canvas within `maxPixels` device pixels (the margin never below a fifth of the short side) */
export function canvasBudget(w: number, h: number, dpr: number, maxPixels: number): { margin: number; dpr: number } {
  let margin = overscan(w, h);
  let d = dpr;
  const px = (mg: number, r: number) => (w + 2 * mg) * r * ((h + 2 * mg) * r);
  while (px(margin, d) > maxPixels && margin > Math.round(Math.min(w, h) * 0.2)) margin = Math.max(Math.round(Math.min(w, h) * 0.2), margin - Math.round(Math.min(w, h) * 0.05));
  while (px(margin, d) > maxPixels && d > 1) d = Math.max(1, d - 0.25);
  return { margin, dpr: d };
}

/** does the painted canvas, moved and scaled to the present view, still cover the screen? */
export function canvasCovers(p: Painted, v: View, w: number, h: number): boolean {
  const r = v.scale / p.scale;
  const cx = v.bx - r * p.bx, cy = v.by - r * p.by;
  return r * -p.margin + cx <= 0.5 && r * (w + p.margin) + cx >= w - 0.5 && r * -p.margin + cy <= 0.5 && r * (h + p.margin) + cy >= h - 0.5;
}

/** repaint mid-gesture: the canvas no longer covers the screen, or has been scaled so far that it is blurry (or coarse) */
export function needsRepaint(p: Painted, v: View, w: number, h: number): boolean {
  const r = v.scale / p.scale;
  return !canvasCovers(p, v, w, h) || r > 2 || r < 0.5;
}
