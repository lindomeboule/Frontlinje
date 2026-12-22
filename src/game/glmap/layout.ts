// What stands where on the GPU map: towns, names, goods, buildings and armies as a flat list of pictures at a map point, moved by screen px.
// Pure: the same rules as the SVG layers (lod.ts, marks.ts, towns.ts); the atlas knows what a picture looks like.
import { FACTORY_BONUS } from '../../sim/balance';
import { UNIT_TYPES } from '../../sim/types';
import type { World } from '../../world/world';
import { buildingSprite, goodsSprite, unitSprite, type SpriteName } from '../art/sprites';
import type { ArmyMarker } from '../mapModel';
import { pillLabel } from '../screenText';
import { kmPerPxOfBucket, lodFor } from '../map/lod';
import {
  badgeWidth, BADGE_H, BADGE_TOP_GAP, BUILDING_PX, closeBoost, ETA_H, goodsDrawKind, goodsPlacement, markSlots, marksVisible, pieceX, PIECE_PX, rowBuildings, type ProvinceMark,
} from '../map/marks';
import { goodsPx, type MapMode, type Side } from '../map/relations';
import type { Box } from '../map/TownLayer';
import { capitalName, layoutNames, townNames, townsOf, type NameItem } from '../map/towns';

export type Pic =
  | { kind: 'sprite'; name: SpriteName }
  | { kind: 'text'; text: string; px: number; bold: boolean; italic?: boolean }
  | { kind: 'badge'; label: string; side: Side; color: string }
  | { kind: 'eta'; text: string }
  | { kind: 'goal'; text: string; color: string }
  | { kind: 'bar'; width: number; share: number }
  | { kind: 'dot'; color: string }
  | { kind: 'arrow' | 'pontoon' | 'shadow' | 'ring' | 'fortRing' };

export interface Item {
  /** map km */
  x: number;
  y: number;
  /** screen px from there to the picture's anchor */
  dx: number;
  dy: number;
  pic: Pic;
  /** which point of the picture stands there: 0–1 from its left and top edge */
  ax: number;
  ay: number;
  /** times the picture's own size; a sprite and a shadow are 1 × 1, so this is their size in px */
  scale: number;
  /** height as a share of what the scale gives (a shadow is flat) */
  squash?: number;
  /** degrees, clockwise, about the map point */
  angle?: number;
}

const item = (x: number, y: number, pic: Pic, dx: number, dy: number, scale = 1, ax = 0.5, ay = 0.5): Item => ({ x, y, pic, dx, dy, scale, ax, ay });
/** a sprite stands on its feet, on a soft shadow */
function standing(out: Item[], x: number, y: number, name: SpriteName, dx: number, dy: number, px: number, shadow = 1): void {
  out.push({ ...item(x, y, { kind: 'shadow' }, dx, dy - px * 0.06, px * shadow), squash: 0.36 });
  out.push(item(x, y, { kind: 'sprite', name }, dx, dy, px, 0.5, 1));
}
const inBox = (b: Box | null, x: number, y: number) => !b || (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);

// ---- towns and names ----

/** further out than this the nations' names say enough */
export const TOWNS_FROM_KM_PER_PX = 16;
/** the small towns, with their names */
const SMALL_TOWNS_FROM_KM_PER_PX = 1.7;
const TOWN_MIN_PX = 9;
/** names come in after the towns: a nation's capital first, the others when the nations' names have begun to fade */
const CAPITAL_NAMES_FROM_KM_PER_PX = 3.2;
const NAMES_FROM = 2.4;
/** from afar a capital is a small dot, and an ordinary town is nothing at all: the map shows countries and armies, the rest comes closer in */
const CAPITAL_PICTURE_FROM = 5.2;
const TOWN_PICTURE_FROM = 2.9;
const NAMES_MAX = 220;

export interface TownInput {
  world: World;
  capitals: ReadonlySet<number>;
  coastal: ReadonlySet<number>;
  harbours?: ReadonlySet<number>;
  /** the names of the towns are left out (the regions map has names of its own) */
  quiet?: boolean;
}

/** size on screen of the town at a province's capital, or 0 for none */
export function townPx(across: number, nation: boolean, kmPerPx: number): number {
  if (kmPerPx > TOWNS_FROM_KM_PER_PX) return 0;
  const px = nation ? Math.min(46, 12 + 110 / kmPerPx) : Math.min(34, (across / kmPerPx) * 0.26);
  return px < TOWN_MIN_PX ? 0 : px;
}

export function layoutTowns(t: TownInput, bucket: number, view: Box | null): Item[] {
  const kmPerPx = kmPerPxOfBucket(bucket);
  const out: Item[] = [], names: (NameItem & { px: number; bold: boolean })[] = [];
  const small = kmPerPx <= SMALL_TOWNS_FROM_KM_PER_PX;
  const fontPx = kmPerPx <= 3.2 ? 13 : 12;
  for (const p of t.world.provinces) {
    const [x, y] = p.center;
    if (!inBox(view, x, y)) continue;
    const nation = t.capitals.has(p.id), across = Math.sqrt(p.areaKm2);
    const far = kmPerPx > (nation ? CAPITAL_PICTURE_FROM : TOWN_PICTURE_FROM);
    const px = far ? 0 : townPx(across, nation, kmPerPx);
    if (far && nation && !t.quiet && kmPerPx <= TOWNS_FROM_KM_PER_PX) out.push(item(x, y, { kind: 'dot', color: '#3a2f22' }, 0, 0));
    if (px) {
      const harbour = t.harbours?.has(p.id) === true;
      if (harbour ? px >= 14 : t.coastal.has(p.id) && px > 24) {
        const q = px * (harbour ? 0.8 : 0.6);
        out.push(item(x, y, { kind: 'sprite', name: harbour ? 'harbour' : 'quay' }, -px * 0.5 - q * 0.42, 3, q, 0.5, 1));
      }
      standing(out, x, y, nation ? 'capital' : 'town', 0, 3, px);
    }
    const text = !(t.quiet && kmPerPx > NAMES_FROM / 2) && kmPerPx <= (nation ? CAPITAL_NAMES_FROM_KM_PER_PX : NAMES_FROM) ? capitalName(p.name, nation, across / kmPerPx, kmPerPx) : '';
    if (text) names.push({ id: p.id, text, x, y: y + (px ? 12 : 9) * kmPerPx, rank: nation ? 0 : 1 + 1e5 / p.areaKm2, px: fontPx, bold: nation });
    if (small)
      townsOf(p).forEach(([tx, ty], i) => {
        if (!inBox(view, tx, ty)) return;
        out.push(item(tx, ty, { kind: 'sprite', name: 'town' }, 0, 3, 14, 0.5, 1));
        const name = townNames(p.id)[i];
        if (name.length * 5 < (across / kmPerPx) * 0.7) names.push({ id: 100000 + p.id * 2 + i, text: name, x: tx, y: ty + 10 * kmPerPx, rank: 1e7 + p.id * 2 + i, px: 11, bold: false });
      });
  }
  for (const n of layoutNames(names, kmPerPx, fontPx).slice(0, NAMES_MAX)) out.push(item(n.x, n.y, { kind: 'text', text: n.text, px: n.px, bold: n.bold }, 0, 0));
  return out;
}

// ---- goods, buildings, construction, field works ----

const PROVINCE_KM = 140;
const GOODS_DOT = { food: '#d9b648', wood: '#8a5a2b', iron: '#7d8a96', coal: '#2f2c2a', oil: '#1f3d4a' } as const;
/** a fortress is a ring until its picture shows; with half the world in view the rings would only be in the way */
const RINGS_FROM_KM_PER_PX = 3.6;
/** a bar is drawn in steps, so a growing one does not fill the atlas */
const BAR_STEPS = 16;
export const barShare = (share: number): number => Math.max(1, Math.round(Math.max(0, Math.min(1, share)) * BAR_STEPS)) / BAR_STEPS;

export function layoutMarks(marks: readonly ProvinceMark[], bucket: number, view: Box | null, mode: MapMode, armies: ReadonlyMap<number, number>): Item[] {
  const kmPerPx = kmPerPxOfBucket(bucket);
  const vis = marksVisible(kmPerPx, mode), close = closeBoost(kmPerPx);
  const shrink = Math.max(0.4, Math.min(1, PROVINCE_KM / kmPerPx / 60));
  const out: Item[] = [];
  const seen = marks.filter((m) => inBox(view, m.x, m.y));
  const kind = goodsDrawKind(vis.goods, seen.length);
  // dots for the goods belong to the goods map; elsewhere they are pictures close up, or nothing
  const goods = mode === 'goods' || (kind === 'sprite' && kmPerPx <= 2.4) ? kind : null;
  const bpx = BUILDING_PX * close;
  for (const m of seen) {
    if (!vis.buildings && mode !== 'regions' && kmPerPx <= RINGS_FROM_KM_PER_PX && m.buildings.includes('fortress')) out.push(item(m.x, m.y, { kind: 'fortRing' }, 0, 0));
    if (goods === 'dot') out.push(item(m.x, m.y, { kind: 'dot', color: GOODS_DOT[m.resource] }, 5, -5));
    const n = armies.get(m.id) ?? 1;
    if (goods === 'sprite') {
      const g = goodsPlacement(n, goodsPx(mode), shrink, close);
      out.push(item(m.x, m.y, { kind: 'sprite', name: goodsSprite(m.resource) }, g.x, g.y, g.px, 0.5, 1));
      if (m.factory) out.push(item(m.x, m.y, { kind: 'text', text: `+${FACTORY_BONUS}%`, px: 10, bold: true }, g.x, g.y - g.px - 5));
    }
    if (!vis.buildings) continue;
    const s = markSlots([0, 0], m.buildings, !!m.construction, n, m.fieldworks);
    const stand = (slot: [number, number], name: SpriteName) => standing(out, m.x, m.y, name, slot[0] * close, slot[1] * close, bpx, 0.9);
    rowBuildings(m.buildings).slice(0, 4).forEach((b, i) => stand(s.buildings[i], buildingSprite(b, false)));
    if (m.fieldworks && s.fieldworks) stand(s.fieldworks, 'fieldworks');
    if (m.construction && s.construction) {
      stand(s.construction, buildingSprite(m.construction.building, true));
      out.push(item(m.x, m.y, { kind: 'bar', width: 20, share: barShare(m.construction.progress) }, s.construction[0] * close, s.construction[1] * close + 3, close));
    }
  }
  return out;
}

// ---- armies ----

/** further out than this an army that is neither friend nor foe is left out: it is not what the player is looking for */
export const NEUTRAL_FROM_KM_PER_PX = 10;
/** and it has a figure from here */
const STRANGER_FIGURE_FROM = 3;

/** a piece's size against its size close by: it shrinks a little toward the view of the whole world */
export function pieceScale(kmPerPx: number): number {
  return kmPerPx <= 4 ? closeBoost(kmPerPx) : Math.max(0.55, 1 - (kmPerPx - 4) * 0.045);
}

/** time left and goal of every march, the selected one's always */
const TAGS_FROM = 4.2;

export interface Piece {
  army: ArmyMarker;
  /** drawn at the army's place, wherever that is this frame: their x and y are not used */
  items: Item[];
  /** the figure's feet, screen px from the army's place (armies on one spot stand in a row) */
  dx: number;
  /** where a click counts, screen px from the army's place */
  hit: { x0: number; y0: number; x1: number; y1: number };
}

export interface ArmyLayout {
  pieces: Piece[];
  /** flags and bridges, which stand still */
  fixed: Item[];
}

const spotOf = (a: ArmyMarker) => (a.anchor !== undefined ? 'p' + a.anchor : Math.round(a.x) + ',' + Math.round(a.y));

export function layoutArmies(armies: readonly ArmyMarker[], bucket: number, selected: number | null, touch = false, quiet = false): ArmyLayout {
  const kmPerPx = kmPerPxOfBucket(bucket), k = pieceScale(kmPerPx), lod = lodFor(kmPerPx);
  const shown = armies.filter((a) => a.side !== 'neutral' || a.inBattle || a.id === selected || (!quiet && kmPerPx <= NEUTRAL_FROM_KM_PER_PX));
  const spots = new Map<string, number>(), seen = new Map<string, number>();
  for (const a of shown) spots.set(spotOf(a), (spots.get(spotOf(a)) ?? 0) + 1);
  const fixed: Item[] = [];
  const pieces = shown.map((a): Piece => {
    if (a.pontoon) fixed.push(item(a.pontoon[0], a.pontoon[1], { kind: 'pontoon' }, 0, 0));
    if (a.goal && (kmPerPx <= TAGS_FROM || a.id === selected)) fixed.push(item(a.goal[0], a.goal[1], { kind: 'goal', text: a.eta ? `Goal · ${a.eta}` : 'Goal', color: a.color }, 0, 0, 1, 0, 1));
    const spot = spotOf(a), n = seen.get(spot) ?? 0, of = spots.get(spot)!;
    seen.set(spot, n + 1);
    // a stranger from afar is its badge alone: it is there, and it is not in the way
    const slight = a.side === 'neutral' && !a.inBattle && a.id !== selected && kmPerPx > STRANGER_FIGURE_FROM;
    if (slight) {
      const label = pillLabel(a.units, a.size), size = k * 0.8, w = (badgeWidth(label.length) / 2) * size, at = pieceX(n, of) * k * 0.5;
      return {
        army: a, dx: at, hit: { x0: at - Math.max(w, touch ? 20 : 0), x1: at + Math.max(w, touch ? 20 : 0), y0: -BADGE_H * size, y1: 4 },
        items: [{ ...item(0, 0, { kind: 'badge', label, side: a.side, color: a.color }, at, 0, size, 0.5, 1) }],
      };
    }
    const S = PIECE_PX * k, x = pieceX(n, of) * k, top = -(PIECE_PX + BADGE_TOP_GAP) * k;
    const items: Item[] = [];
    const add = (pic: Pic, dx: number, dy: number, scale: number, ax = 0.5, ay = 0.5, more: Partial<Item> = {}) => items.push({ ...item(0, 0, pic, dx, dy, scale, ax, ay), ...more });
    if (a.id === selected) add({ kind: 'ring' }, x, -S * 0.04, S * 1.35, 0.5, 0.5, { squash: 0.46 });
    add({ kind: 'shadow' }, x + 2, -S * 0.04, S * 0.95, 0.5, 0.5, { squash: 0.36 });
    if (a.marching) add({ kind: 'arrow' }, x, 0, k, 0, 0.5, { angle: (Math.atan2(a.marching[1] - a.y, a.marching[0] - a.x) * 180) / Math.PI });
    // a boat at sea whoever it is (a distant army too); otherwise the figure, or the unknown one for a distant army
    add({ kind: 'sprite', name: unitSprite(a.boat ? 'ship' : a.far ? 'unknown' : a.lead) }, x, S * 0.02, S, 0.5, 1);
    if (a.digging !== undefined) add({ kind: 'bar', width: 22, share: barShare(a.digging) }, x, 4 * k, k);
    if (a.inBattle) add({ kind: 'sprite', name: 'battle' }, x, S * 0.05, S * 1.2, 0.5, 1);
    const label = pillLabel(a.units, a.size);
    add({ kind: 'badge', label, side: a.side, color: a.color }, x, top, k, 0.5, 0);
    const eta = a.eta !== undefined && (kmPerPx <= TAGS_FROM || a.id === selected);
    if (eta) add({ kind: 'eta', text: a.eta! }, x, top - 3 * k, k, 0.5, 1);
    // the row of units per type is wide: it shows for the selected army, or when nothing else stands on the spot
    if (lod.split && a.split && (a.id === selected || (of === 1 && kmPerPx <= 1.6)))
      add({ kind: 'text', text: UNIT_TYPES.map((t) => a.split![t]).join(' · '), px: 10.5, bold: true }, x, top - (eta ? ETA_H + 11 : 8) * k, k);
    const half = Math.max(touch ? 24 : 0, (PIECE_PX / 2) * k, (badgeWidth(label.length) / 2) * k);
    return { army: a, items, dx: x, hit: { x0: x - half, x1: x + half, y0: top - (touch ? 8 : 2), y1: touch ? 14 : 4 } };
  });
  return { pieces, fixed };
}

export const BADGE = { height: BADGE_H, width: badgeWidth, etaHeight: ETA_H };
