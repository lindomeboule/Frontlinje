// What stands where on the GPU map: towns, names, goods, buildings and armies as a flat list of pictures at a map point, moved by screen px.
// Pure: the same rules as the SVG layers (lod.ts, marks.ts, towns.ts); the atlas knows what a picture looks like.
import { boatOf } from '../map/marks';
import type { World } from '../../world/world';
import { oldCity, VIKING_WORLD } from '../../world/eras';
import { buildingSprite, goodsSprite, heroSprite, unitSprite, type SpriteName } from '../art/sprites';
import type { ArmyMarker } from '../mapModel';
import { pillLabel } from '../screenText';
import { legPoint } from '../map/roads';
import { kmPerPxOfBucket } from '../map/lod';
import {
  badgeWidth, BADGE_H, BADGE_TOP_GAP, BUILDING_PX, closeBoost, ETA_H, goodsDrawKind, goodsPlacement, markSlots, marksVisible, pieceX, PIECE_PX, rowBuildings, type FlightMark, type ProvinceMark,
} from '../map/marks';
import type { PlaceKind, UnitType } from '../../sim/types';
import { FLAG_FOOT } from '../art/flags';
import type { FlagDesign } from '../../sim/looks';
import { PAPER } from '../art/palette';
import { goodsPx, SIDE_COLOR, type MapMode, type Side } from '../map/relations';
import type { Box } from '../map/TownLayer';
import type { MapSign } from '../ui/Signs';
import { capitalName, layoutNames, type NameBox, type NameItem } from '../map/towns';

export type Pic =
  | { kind: 'sprite'; name: SpriteName }
  | { kind: 'text'; text: string; px: number; bold: boolean; italic?: boolean }
  | { kind: 'badge'; label: string; side: Side; color: string }
  | { kind: 'plate'; rows: [UnitType, number][]; power: number; /** the stars of each row */ stars?: number[]; side: Side; color: string }
  | { kind: 'eta'; text: string }
  /** an arrow on the road an army marches */
  | { kind: 'heading'; side: Side }
  /** what a province gives a day; `extra`: more than by itself */
  | { kind: 'yield'; text: string; extra: boolean }
  | { kind: 'goal'; text: string; color: string }
  /** a board on a pole, that allies put up for each other */
  | { kind: 'sign'; text: string; color: string }
  | { kind: 'bar'; width: number; share: number }
  | { kind: 'dot'; color: string }
  /** the sign of a special place */
  | { kind: 'medal'; of: PlaceKind }
  | { kind: 'here'; color: string }
  | { kind: 'flag'; nation: number; color: string; /** a flag of its player's own */ own?: FlagDesign }
  | { kind: 'place' | 'arrow' | 'pontoon' | 'shadow' | 'ring' | 'fortRing' };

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
  /** it stands back, for something else is looked at */
  faint?: true;
  /** it moves the way it points, so many km and then from the start again; the first on a road comes up and the last fades away */
  slide?: { km: number; first: boolean; last: boolean };
  /** it pushes forward on the spot, the way it points */
  nudge?: true;
}

/** the army that is looked at, or one of several chosen at once */
export const isFocus = (a: ArmyMarker, selected: number | null): boolean => a.id === selected || a.chosen === true;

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
/** names come in after the towns: a nation's capital first, the others when the nations' names have begun to fade */
const CAPITAL_NAMES_FROM_KM_PER_PX = 4.4;
export const NAMES_FROM = 2.6;
/** from afar a capital is a small dot, and the other provinces have nothing: the map shows countries and armies, the rest comes closer in */
const CAPITAL_PICTURE_FROM = 5.2;
const DOTS_FROM = 3.4;
const NAMES_MAX = 220;

export interface TownInput {
  world: World;
  capitals: ReadonlySet<number>;
  harbours?: ReadonlySet<number>;
  /** who holds a province, and their colour: a taken capital flies the flag of its new master */
  holderOf?(province: number): { nation: number; color: string; own?: FlagDesign };
  /** provinces with an army standing in them: a capital's flag moves aside so both are seen, and names keep clear of them */
  occupied?: ReadonlySet<number>;
  /** the room one figure with its sign takes, screen px from its feet */
  figure?: NameBox;
  /** the names of the towns are left out (the regions map has names of its own) */
  quiet?: boolean;
  /** only the capitals have names */
  capitalsOnly?: boolean;
}

/** size on screen of a capital's flag, or 0 while it is only a dot */
export const capitalPx = (kmPerPx: number): number => (kmPerPx > CAPITAL_PICTURE_FROM ? 0 : Math.min(56, 26 + 62 / kmPerPx));

/** size on screen of a province's marker: it grows as the view comes closer, and stays small in a small province */
const placePx = (kmPerPx: number, across: number): number => Math.max(8, Math.min(24, 12 + (DOTS_FROM - kmPerPx) * 4.5, (across / kmPerPx) * 0.3));

/** Every province has a round marker and its name; a country's capital has a flag as well, and its name is larger. */
export function layoutTowns(t: TownInput, bucket: number, view: Box | null): Item[] {
  const kmPerPx = kmPerPxOfBucket(bucket);
  const out: Item[] = [], names: (NameItem & { px: number; bold: boolean })[] = [];
  const fontPx = kmPerPx <= 1.8 ? 14 : 13;
  for (const p of t.world.provinces) {
    const [x, y] = p.center;
    // land that no road leads to is only there to be seen (the land round the states)
    if (!inBox(view, x, y) || !p.links.length) continue;
    const nation = t.capitals.has(p.id), across = Math.sqrt(p.areaKm2);
    const px = nation && !t.quiet ? capitalPx(kmPerPx) : 0;
    if (px) out.push(item(x, y, { kind: 'place' }, 0, 0, Math.max(9, px * 0.27)), item(x, y, { kind: 'flag', ...(t.holderOf?.(p.id) ?? { nation: p.nation, color: PAPER }) }, t.occupied?.has(p.id) ? -px * 1.08 : 0, 0, px, ...FLAG_FOOT));
    else if (nation && !t.quiet && kmPerPx <= TOWNS_FROM_KM_PER_PX) out.push(item(x, y, { kind: 'dot', color: '#3a2f22' }, 0, 0, 1.2));
    else if (!nation && kmPerPx <= DOTS_FROM) out.push(item(x, y, { kind: 'place' }, 0, 0, placePx(kmPerPx, across)));
    // a harbour is a building the player has paid for: it shows beside whatever stands there
    if (t.harbours?.has(p.id) && kmPerPx <= DOTS_FROM) out.push(item(x, y, { kind: 'sprite', name: 'harbour' }, -(px / 2 + 13), 4, 24, 0.5, 1));
    if (t.quiet && kmPerPx > NAMES_FROM / 2) continue;
    if (t.capitalsOnly && !nation) continue;
    if (kmPerPx > (nation ? CAPITAL_NAMES_FROM_KM_PER_PX : NAMES_FROM)) continue;
    const text = nation ? `${t.quiet ? '★ ' : ''}${cityOf(t.world, p.id) ?? p.name}` : capitalName(p.name, false, across / kmPerPx, kmPerPx);
    if (text) names.push({ id: p.id, text, x, y: y + (px ? 13 : 9 + placePx(kmPerPx, across) / 2) * kmPerPx, rank: nation ? 0 : 1 + 1e5 / p.areaKm2, px: nation ? fontPx + 2 : fontPx, bold: nation });
  }
  const f = t.figure, blocked = !f || !names.length ? [] : [...(t.occupied ?? [])].map((p): NameBox => {
    const [x, y] = t.world.provinces[p].center;
    return { x0: x + f.x0 * kmPerPx, x1: x + f.x1 * kmPerPx, y0: y + f.y0 * kmPerPx, y1: y + f.y1 * kmPerPx };
  });
  for (const n of layoutNames(names, kmPerPx, fontPx, blocked).slice(0, NAMES_MAX)) out.push(item(n.x, n.y, { kind: 'text', text: n.text, px: n.px, bold: n.bold }, 0, 0));
  return out;
}

const cities = new WeakMap<World, Map<number, string>>();
/** the city a country's capital is in the world, if this is its province (a government that has fled sits in a province without one) */
export function cityOf(world: World, province: number): string | undefined {
  if (world === VIKING_WORLD) return oldCity(province);
  let m = cities.get(world);
  if (!m) cities.set(world, (m = new Map(world.nations.flatMap((n) => (n.capital !== undefined && n.city ? [[n.capital, n.city] as const] : [])))));
  return m.get(province);
}

/** the zoom at which a country's name and the figures on its land are weighed against each other */
const WEIGHED_AT = 4;
/** A country's name of which standing armies would cover a quarter or more is left out: letters behind figures cannot be read, and only make the map untidy. */
export function covered(l: { x: number; y: number; angle: number; size: number; text: string }, feet: readonly (readonly [number, number])[], small: number): boolean {
  const f = figureBox(WEIGHED_AT, small), half = ((f.x1 - f.x0) / 2) * WEIGHED_AT, tall = (f.y1 - f.y0) * WEIGHED_AT;
  const a = (l.angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), long = (l.text.length * l.size * 0.85) / 2, wide = l.size / 2;
  const along = half * Math.abs(cos) + (tall / 2) * Math.abs(sin), across = half * Math.abs(sin) + (tall / 2) * Math.abs(cos);
  let hidden = 0;
  for (const [x, y] of feet) {
    const dx = x - l.x, dy = y - tall / 2 - l.y, u = Math.abs(dx * cos + dy * sin), v = Math.abs(dy * cos - dx * sin);
    if (v < wide + across) hidden += Math.max(0, Math.min(long, u + along) - Math.max(-long, u - along));
  }
  return hidden > long / 2;
}

// ---- goods, buildings, construction, field works ----

const PROVINCE_KM = 140;
const GOODS_DOT = { food: '#d9b648', wood: '#8a5a2b', iron: '#7d8a96', coal: '#2f2c2a', oil: '#1f3d4a' } as const;
/** a fortress is a ring until its picture shows; with half the world in view the rings would only be in the way */
const RINGS_FROM_KM_PER_PX = 3.6;
/** a bar is drawn in steps, so a growing one does not fill the atlas */
const BAR_STEPS = 16;
export const barShare = (share: number): number => Math.max(1, Math.round(Math.max(0, Math.min(1, share)) * BAR_STEPS)) / BAR_STEPS;

/** the signs of special places are seen from here, as soon as the flags are */
const PLACES_FROM = 5.2;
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
    if (goods === 'dot') out.push(item(m.x, m.y, { kind: 'dot', color: GOODS_DOT[m.resource] }, 0, 0, kmPerPx <= DOTS_FROM ? 1.9 : 1.3)); // in the middle of the province's marker
    const n = armies.get(m.id) ?? 1;
    if (m.place && mode !== 'regions' && kmPerPx <= PLACES_FROM) out.push(item(m.x, m.y, { kind: 'medal', of: m.place }, MEDAL.dx, MEDAL.dy, medalScale(kmPerPx)));
    if (goods === 'sprite') {
      const g = goodsPlacement(n, goodsPx(mode), shrink, close);
      out.push(item(m.x, m.y, { kind: 'sprite', name: goodsSprite(m.resource) }, g.x, g.y, g.px, 0.5, 1));
      // an own province tells what it gives, in green when its buildings add to it
      if (m.gives !== undefined) out.push(item(m.x, m.y, { kind: 'yield', text: `${m.gives}${m.bonus && close > 1.2 ? ` (+${m.bonus}%)` : ''}`, extra: m.bonus > 0 }, g.x, g.y - g.px + 1, 1, 0.5, 1));
    }
    if (!vis.buildings) continue;
    const s = markSlots([0, 0], m.buildings, !!m.construction, n, m.fieldworks);
    const stand = (slot: [number, number], name: SpriteName) => standing(out, m.x, m.y, name, slot[0] * close, slot[1] * close, bpx, 0.9);
    rowBuildings(m.buildings).slice(0, 4).forEach((b, i) => stand(s.buildings[i], buildingSprite(b, false)));
    if (m.fieldworks && s.fieldworks) stand(s.fieldworks, 'fieldworks');
    if (m.construction && s.construction) {
      stand(s.construction, buildingSprite(m.construction.building, true, m.resource));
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

/** a piece's size: the same however close the map is, so that coming closer gives room between them, and a little smaller toward the view of the whole world */
export function pieceScale(kmPerPx: number): number {
  return kmPerPx <= 4 ? 0.82 : Math.max(0.52, 0.82 - (kmPerPx - 4) * 0.03);
}

/** the signs over the figures are to be read: a little bigger than the figures' own size gives */
const SIGN = 1.45;
/** what one figure and its sign cover, screen px from its feet; `small`: how much smaller than laid out everything is drawn */
export function figureBox(kmPerPx: number, small: number): NameBox {
  const k = pieceScale(kmPerPx) * small;
  return { x0: -15 * k, x1: 15 * k, y0: -(PIECE_PX + BADGE_TOP_GAP + BADGE_H * (SIGN - 1)) * k, y1: 0 };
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

/** Tags that would lie on each other are left out: of marches to one goal the first one's is kept, and the time left only where it can be read. */
function thinTags(pieces: Piece[], fixed: Item[], selected: number | null, kmPerPx: number): ArmyLayout {
  const goals = new Set<string>(), boxes: [number, number, number, number][] = [];
  const first = (a: Piece, b: Piece) => Number(b.army.id === selected) - Number(a.army.id === selected) || Number(b.army.side === 'self') - Number(a.army.side === 'self') || a.army.id - b.army.id;
  const drop = new Set<Item>();
  for (const p of [...pieces].sort(first)) {
    const tag = p.items.find((i) => i.pic.kind === 'eta');
    if (!tag || tag.pic.kind !== 'eta') continue;
    const x = p.army.x / kmPerPx + tag.dx, y = p.army.y / kmPerPx + tag.dy, half = ((tag.pic.text.length * 5.5 + 8) / 2) * tag.scale, h = ETA_H * tag.scale;
    const box: [number, number, number, number] = [x - half, y - h, x + half, y];
    const onAnother = boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
    if (onAnother && p.army.id !== selected) drop.add(tag);
    else boxes.push(box);
  }
  return {
    pieces: drop.size ? pieces.map((p) => (p.items.some((i) => drop.has(i)) ? { ...p, items: p.items.filter((i) => !drop.has(i)) } : p)) : pieces,
    fixed: fixed.filter((i) => {
      if (i.pic.kind !== 'goal') return true;
      const at = `${Math.round(i.x)},${Math.round(i.y)}`;
      return !goals.has(at) && goals.add(at);
    }),
  };
}

/** armies on the same way are drawn as one when they are nearer than this on the screen */
const COLUMN_PX = 64;

/** one marker for several armies: the first is the biggest, and it is its place and figure that show */
function asOne(all: readonly ArmyMarker[]): ArmyMarker {
  const a = all[0], known = all.every((b) => b.units !== undefined);
  const kinds = new Map<UnitType, number>(), stars: NonNullable<ArmyMarker['stars']> = {};
  for (const b of all) for (const [t, n] of b.plate ?? []) kinds.set(t, (kinds.get(t) ?? 0) + n), (stars[t] = Math.max(stars[t] ?? 0, b.stars?.[t] ?? 0));
  const units = all.reduce((n, b) => n + (b.units ?? 0), 0), plate = [...kinds].sort((x, y) => y[1] - x[1]);
  return {
    id: a.id, x: a.x, y: a.y, color: a.color, side: a.side, inBattle: false, anchor: a.anchor, lead: a.lead, hero: a.hero ?? all.find((b) => b.hero)?.hero, far: a.far, boat: a.boat, title: a.title,
    ...(known ? { units, plate, power: all.reduce((n, b) => n + (b.power ?? 0), 0) } : { size: 'large' as const }),
    ...(Object.values(stars).some(Boolean) ? { stars } : {}),
  };
}

/**
 * Armies of one country that stand in one province, or march the same way close after each other, are drawn as one at every
 * zoom: a map full of figures for one unit each tells nobody anything. The chosen army and those in battle keep to themselves.
 */
export function stackArmies(armies: readonly ArmyMarker[], kmPerPx: number, selected: number | null): ArmyMarker[] {
  const together = new Map<string, ArmyMarker[]>();
  const keyOf = (a: ArmyMarker): string | null => {
    // a hero by itself is a piece of its own, and so is a work under way
    if (a.id === selected || a.inBattle || a.lead === 'hero' || a.digging !== undefined || a.pontoon) return null;
    const who = `${a.color}|${a.side}|${a.boat}|${!!a.chosen}|${a.far}`;
    if (!a.marching) return a.anchor === undefined ? null : `${who}|at${a.anchor}`;
    const leg = a.legs?.[0];
    return `${who}|to${a.marching}|${leg ? `${leg.a}|${leg.track}|${a.goal}` : ''}`;
  };
  for (const a of [...armies].sort((p, q) => (q.units ?? 0) - (p.units ?? 0) || p.id - q.id)) {
    const key = keyOf(a);
    if (key === null) continue;
    const list = together.get(key);
    if (list) list.push(a);
    else together.set(key, [a]);
  }
  const stands = new Map<number, ArmyMarker>(), gone = new Set<number>();
  for (const list of together.values()) {
    const left = [...list];
    while (left.length > 1) {
      const a = left.shift()!, near = left.filter((b) => !a.marching || Math.hypot(a.x - b.x, a.y - b.y) <= COLUMN_PX * kmPerPx);
      if (!near.length) continue;
      for (const b of near) left.splice(left.indexOf(b), 1), gone.add(b.id);
      const all = [a, ...near], units = all.reduce((n, b) => n + (b.units ?? 0), 0);
      stands.set(a.id, {
        ...a, ...asOne(all), marching: a.marching, legs: a.legs, goal: a.goal, eta: a.eta, chosen: a.chosen, movable: all.every((b) => b.movable) ? true : undefined,
        stack: all.map((b) => b.id), title: `${all.length} armies${units ? `, ${units} units` : ''}`,
      });
    }
  }
  return armies.flatMap((a) => (gone.has(a.id) ? [] : (stands.get(a.id) ?? a)));
}

/** armies nearer each other than this on the screen would hide each other's badges */
const GATHER_PX = 34;
/** from here on every army is shown for itself, however tight they stand */
const GATHER_FROM = 1.5;

/**
 * Armies of one country that lie too close to be told apart are drawn as one, with all their units on the badge. The chosen
 * army and those in battle stay as they are, and so do the ones on one spot close by, which stand in a row.
 */
export function gatherArmies(armies: readonly ArmyMarker[], kmPerPx: number, selected: number | null): ArmyMarker[] {
  if (kmPerPx < GATHER_FROM) return [...armies];
  const near = GATHER_PX * pieceScale(kmPerPx) * kmPerPx;
  const free = (a: ArmyMarker) => a.id !== selected && !a.inBattle && !a.chosen;
  // the biggest first: the small ones around it join it, and it is its place and figure that show
  const order = [...armies].sort((a, b) => (b.units ?? 0) - (a.units ?? 0) || a.id - b.id);
  const taken = new Set<number>(), stands = new Map<number, ArmyMarker>();
  for (const a of order) {
    if (taken.has(a.id)) continue;
    taken.add(a.id);
    const with_ = free(a) ? order.filter((b) => !taken.has(b.id) && free(b) && !(kmPerPx <= PLATES_FROM && spotOf(a) === spotOf(b)) && b.color === a.color && b.side === a.side && b.boat === a.boat && Math.hypot(a.x - b.x, a.y - b.y) < near) : [];
    if (!with_.length) {
      stands.set(a.id, a);
      continue;
    }
    for (const b of with_) taken.add(b.id);
    const all = [a, ...with_], one = asOne(all), many = all.reduce((n, b) => n + (b.stack?.length ?? 1), 0);
    stands.set(a.id, { ...one, title: `${many} armies${one.units !== undefined ? `, ${one.units} units` : ''}: click to come closer`, gathered: many });
  }
  // in the order they came in, so that nothing changes place on the screen from one step to the next
  return armies.flatMap((a) => stands.get(a.id) ?? []);
}

const spotOf = (a: ArmyMarker) => (a.anchor !== undefined ? 'p' + a.anchor : Math.round(a.x) + ',' + Math.round(a.y));

/** Plates that would lie on another one: the chosen army's comes first, then the biggest; the rest show their number alone. */
function crowdedPlates(shown: readonly ArmyMarker[], spots: ReadonlyMap<string, number>, kmPerPx: number, k: number, selected: number | null): Set<number> {
  const out = new Set<number>();
  if (kmPerPx > PLATES_FROM) return out;
  const seen = new Map<string, number>(), boxes: { a: ArmyMarker; x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const a of shown) {
    const spot = spotOf(a), n = seen.get(spot) ?? 0;
    seen.set(spot, n + 1);
    if (!a.plate?.length || (a.plate.length < 2 && !a.stars && a.id !== selected)) continue; // of one kind: the figure and its number say it all
    const { w, h } = plateSize(a.plate.length, !!a.stars), x = a.x / kmPerPx + pieceX(n, spots.get(spot)!) * k, y = a.y / kmPerPx - PIECE_PX * k;
    boxes.push({ a, x0: x - (w / 2) * k * SIGN, x1: x + (w / 2) * k * SIGN, y0: y - h * k * SIGN, y1: y });
  }
  boxes.sort((p, q) => Number(isFocus(q.a, selected)) - Number(isFocus(p.a, selected)) || (q.a.units ?? 0) - (p.a.units ?? 0) || p.a.id - q.a.id);
  const kept: typeof boxes = [], room = 4 * k; // a little on top of each other is still easy to read
  for (const b of boxes)
    if (!isFocus(b.a, selected) && kept.some((o) => b.x0 + room < o.x1 && b.x1 - room > o.x0 && b.y0 + room < o.y1 && b.y1 - room > o.y0)) out.add(b.a.id);
    else kept.push(b);
  return out;
}

/** the sign of a special place, beside its town: where its middle is, screen px, and how wide the picture is */
const MEDAL = { dx: 22, dy: -10, w: 26 };
const medalScale = (kmPerPx: number): number => (kmPerPx <= 2.6 ? 1.25 : 1);

/** How far to the right of a town its flag or the sign of its special place reaches, screen px: what is written there begins after it. */
export function besideTown(t: { world: World; capitals: ReadonlySet<number>; occupied: ReadonlySet<number>; marks?: readonly ProvinceMark[]; quiet: boolean }, bucket: number): Map<string, number> {
  const kmPerPx = kmPerPxOfBucket(bucket), out = new Map<string, number>();
  if (t.quiet) return out;
  const reach = (x: number, y: number, px: number) => out.set(`${x},${y}`, Math.max(px, out.get(`${x},${y}`) ?? 0));
  if (kmPerPx <= PLACES_FROM) for (const m of t.marks ?? []) if (m.place) reach(m.x, m.y, MEDAL.dx + (MEDAL.w / 2) * medalScale(kmPerPx) + 3);
  // beside an army the flag stands to the left
  for (const id of t.capitals) if (!t.occupied.has(id)) reach(...t.world.provinces[id].center, capitalPx(kmPerPx) + 3);
  return out;
}

/** `beside`: what stands to the right of the towns (see `besideTown`) */
export function layoutArmies(armies: readonly ArmyMarker[], bucket: number, selected: number | null, touch = false, quiet = false, badges = false, beside?: ReadonlyMap<string, number>): ArmyLayout {
  const kmPerPx = kmPerPxOfBucket(bucket), k = pieceScale(kmPerPx);
  const stacked = stackArmies(armies.filter((a) => a.side !== 'neutral' || a.inBattle || a.id === selected || (!quiet && kmPerPx <= NEUTRAL_FROM_KM_PER_PX)), kmPerPx, selected);
  const shown = gatherArmies(stacked, kmPerPx, selected);
  const spots = new Map<string, number>(), seen = new Map<string, number>();
  for (const a of shown) spots.set(spotOf(a), (spots.get(spotOf(a)) ?? 0) + 1);
  // an army is chosen: it stands out with its way, and the others stand back (but not the enemy's, for that is where it may be going)
  const focus = shown.some((a) => isFocus(a, selected));
  const back = (a: ArmyMarker) => focus && !isFocus(a, selected) && !a.inBattle && a.side !== 'enemy';
  const crowded = crowdedPlates(shown, spots, kmPerPx, k, selected);
  const fixed: Item[] = [];
  const goalsOf = [...shown].sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || Number(b.side === 'self') - Number(a.side === 'self'));
  for (const a of goalsOf)
    if (a.goal && !back(a) && (kmPerPx <= TAGS_FROM || a.id === selected)) fixed.push(item(a.goal[0], a.goal[1], { kind: 'goal', text: a.eta ? `Goal · ${a.eta}` : 'Goal', color: a.color }, beside?.get(`${a.goal[0]},${a.goal[1]}`) ?? 0, 0, 1.35, 0, 1));
  const laid = new Map<string, Item>(); // an arrow is laid once, however many go that way
  if (kmPerPx <= HEADINGS_FROM) for (const a of stacked) if (!back(a)) headings(fixed, a, kmPerPx, k, laid);
  const pieces = shown.map((a): Piece => {
    if (a.pontoon) fixed.push(item(a.pontoon[0], a.pontoon[1], { kind: 'pontoon' }, 0, 0));
    const spot = spotOf(a), n = seen.get(spot) ?? 0, of = spots.get(spot)!;
    seen.set(spot, n + 1);
    // a stranger from afar is its badge alone: it is there, and it is not in the way
    // (and so is everybody, for a player who wants it so)
    const slight = (badges || (a.side === 'neutral' && kmPerPx > STRANGER_FIGURE_FROM)) && !a.inBattle && a.id !== selected;
    if (slight) {
      const label = pillLabel(a.units, a.size), size = k * 0.8, w = (badgeWidth(label.length) / 2) * size, at = pieceX(n, of) * k * 0.5;
      return {
        army: a, dx: at, hit: { x0: at - Math.max(w, touch ? 20 : 0), x1: at + Math.max(w, touch ? 20 : 0), y0: -BADGE_H * size, y1: 4 },
        items: [{ ...item(0, 0, { kind: 'badge', label, side: a.side, color: a.color }, at, 0, size, 0.5, 1) }],
      };
    }
    const S = PIECE_PX * k, x = pieceX(n, of) * k, t = k * SIGN, top = -(PIECE_PX + BADGE_TOP_GAP + BADGE_H * (SIGN - 1)) * k;
    const items: Item[] = [];
    const add = (pic: Pic, dx: number, dy: number, scale: number, ax = 0.5, ay = 0.5, more: Partial<Item> = {}) => items.push({ ...item(0, 0, pic, dx, dy, scale, ax, ay), ...more });
    // on the march: a disc on the very spot of the road where it is, under the figure's feet
    if (a.legs?.length && !a.inBattle) add({ kind: 'here', color: SIDE_COLOR[a.side] }, 0, 0, k);
    if (a.id === selected || a.chosen) add({ kind: 'ring' }, x, -S * 0.04, S * 1.35, 0.5, 0.5, { squash: 0.46 });
    add({ kind: 'shadow' }, x + 2, -S * 0.04, S * 0.95, 0.5, 0.5, { squash: 0.36 });
    // one's own have arrows along the whole way; of the others only the next step is known
    if (a.marching && !a.legs?.length) add({ kind: 'arrow' }, x, 0, k, 0, 0.5, { angle: (Math.atan2(a.marching[1] - a.y, a.marching[0] - a.x) * 180) / Math.PI, nudge: true });
    // a boat at sea whoever it is (a distant army too); otherwise the figure, or the unknown one for a distant army
    add({ kind: 'sprite', name: a.lead === 'hero' && a.hero && !a.boat ? heroSprite(a.hero) : unitSprite(a.boat ? boatOf(a.lead) : a.far ? 'unknown' : a.lead) }, x, S * 0.02, S, 0.5, 1);
    if (a.hero && a.lead !== 'hero') add({ kind: 'sprite', name: heroSprite(a.hero) }, x + S * 0.52, S * 0.06, S * 0.62, 0.5, 1);
    if (a.digging !== undefined) add({ kind: 'bar', width: 22, share: barShare(a.digging) }, x, 4 * k, k);
    if (a.inBattle) add({ kind: 'sprite', name: 'battle' }, x, S * 0.05, S * 1.2, 0.5, 1);
    const label = pillLabel(a.units, a.size);
    // close by, or when chosen, the badge is a plate that tells what the army is made of
    const plate = a.plate && a.plate.length > 0 && !back(a) && !crowded.has(a.id) && (a.id === selected || a.plate.length > 1 || !!a.stars) && (kmPerPx <= PLATES_FROM || a.id === selected) ? plateSize(a.plate.length, !!a.stars) : null;
    const lift = plate ? (plate.h - BADGE_H) * t + 9 * k : 0; // the plate clears the head
    if (plate) add({ kind: 'plate', rows: a.plate!, power: a.power ?? 0, ...(a.stars ? { stars: a.plate!.map(([t]) => a.stars![t] ?? 0) } : {}), side: a.side, color: a.color }, x, top - lift, t, 0.5, 0);
    else add({ kind: 'badge', label, side: a.side, color: a.color }, x, top, t, 0.5, 0);
    const eta = a.eta !== undefined && !back(a) && !crowded.has(a.id) && (kmPerPx <= TAGS_FROM || a.id === selected);
    if (eta) add({ kind: 'eta', text: a.eta! }, x, top - lift - 3 * k, t, 0.5, 1);
    const half = Math.max(touch ? 27 : 0, (PIECE_PX / 2) * k, ((plate?.w ?? badgeWidth(label.length)) / 2) * t);
    if (back(a)) for (const i of items) i.faint = true;
    return { army: a, items, dx: x, hit: { x0: x - half, x1: x + half, y0: top - lift - (touch ? 8 : 2), y1: touch ? 14 : 4 } };
  });
  return thinTags(pieces, fixed, selected, kmPerPx);
}

/** The signs of allies: a small flag beside the town at every zoom, several in one place above each other. */
export function layoutSigns(signs: readonly MapSign[], world: World): Item[] {
  const at = new Map<number, number>();
  return signs.flatMap((s) => {
    const p = world.provinces[s.province], n = at.get(s.province) ?? 0;
    if (!p) return [];
    at.set(s.province, n + 1);
    return [item(p.center[0], p.center[1], { kind: 'sign', text: s.text, color: s.color }, 12, -1 - n * 25, 1.45, 0, 1)];
  });
}

/** drones and planes in the air, with a ring in the colour of friend or foe */
export function layoutFlights(flights: readonly FlightMark[], bucket: number): Item[] {
  const k = pieceScale(kmPerPxOfBucket(bucket));
  return flights.flatMap((f) => [
    item(f.x, f.y, { kind: 'dot', color: f.mine ? SIDE_COLOR.self : SIDE_COLOR.enemy }, 0, 0, 5.2 * k),
    item(f.x, f.y, { kind: 'sprite', name: unitSprite(f.kind) }, 0, 0, (f.kind === 'drone' ? 26 : 34) * k),
  ]);
}

/** room for the stars of experience, between the unit and its number */
const STARS_W = 22;
/** arrows along the whole way of an own or allied army come in from here, so far apart on the screen */
const HEADINGS_FROM = 9, HEADING_PX = 36, HEADING_SCALE = 1.4;
function headings(out: Item[], a: ArmyMarker, kmPerPx: number, k: number, laid: Map<string, Item>): void {
  for (const l of a.legs ?? []) {
    const kind = l.track ? 'track' : 'road', end = l.to ?? 1, px = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / kmPerPx;
    // at the same places of the road whoever marches there, clear of the towns at its ends and of the figure
    const n = Math.max(1, Math.round((px - 16) / HEADING_PX));
    const slots: number[] = [];
    for (let i = 0; i < n; i++) if ((i + 0.6) / n <= end && ((i + 0.6) / n - l.from) * px >= 16 && px >= 30) slots.push(i);
    for (const i of slots) {
      // each goes from its own place to the next one's, where that one set out: together they flow along the road
      const t = (i + 0.1) / n, to = Math.min((i + 1.1) / n, end, 1 - 8 / px), first = i === slots[0], last = i === slots[slots.length - 1], key = `${a.side}|${kind}|${l.a}|${l.b}|${i}`;
      const there = laid.get(key);
      if (there?.slide) {
        there.slide.first &&= first;
        there.slide.last &&= last;
        continue;
      }
      const at = legPoint(l.a, l.b, t, kind), on = legPoint(l.a, l.b, Math.max(t + 0.01, to), kind);
      // to the right of the road's middle, so that those who go the other way have the other side
      const turn = Math.atan2(on[1] - at[1], on[0] - at[0]);
      const arrow: Item = { ...item(at[0], at[1], { kind: 'heading', side: a.side }, 0, 0, Math.max(0.8, k) * HEADING_SCALE), dx: 0, dy: 5 * k, angle: (turn * 180) / Math.PI, slide: { km: Math.hypot(on[0] - at[0], on[1] - at[1]), first, last } };
      laid.set(key, arrow);
      out.push(arrow);
    }
  }
}

/** the plate above an army: a line for each kind of unit (the smallest are left out past the fourth), and its strength below */
export const PLATE_ROWS = 4;
export const plateSize = (kinds: number, stars = false): { w: number; h: number } => ({ w: 44 + (stars ? STARS_W : 0), h: 8 + Math.min(PLATE_ROWS, kinds) * 13 + 15 });
/** plates come in from here */
const PLATES_FROM = 1.15;

export const BADGE = { height: BADGE_H, width: badgeWidth, etaHeight: ETA_H };
