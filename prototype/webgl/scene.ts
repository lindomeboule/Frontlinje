// What both maps are given: the same world, terrain, colours, armies and nation names.
import { createWorldGame, colorNations } from '../../src/sim/worldSetup';
import type { UnitType } from '../../src/sim/types';
import { WORLD } from '../../src/world/world';
import type { ArmyMarker } from '../../src/game/mapModel';
import type { Side } from '../../src/game/map/relations';
import { insideShapes, interiorPoints, labelAxis } from '../../src/game/mapModel';
import type { P } from './geom';

export const world = WORLD;
export const PLAYER = world.nations.findIndex((n) => n.name === 'Sweden');
const game = createWorldGame(world, { seed: 7, human: PLAYER });
export const terrain = game.provinces.map((p) => p.terrain);
export const owners = game.provinces.map((p) => p.owner);
export const colors = colorNations(world);
export const capitals = game.nations.map((n) => n.capital);
const enemies = new Set(['Russia', 'Germany'].map((n) => world.nations.findIndex((w) => w.name === n)));
const allies = new Set(['Norway', 'Finland'].map((n) => world.nations.findIndex((w) => w.name === n)));
export const sides: Side[] = world.nations.map((_, i) => (i === PLAYER ? 'self' : enemies.has(i) ? 'enemy' : allies.has(i) ? 'ally' : 'neutral'));

export interface Army {
  id: number;
  owner: number;
  units: number;
  lead: UnitType;
  at: number;
  /** provinces ahead, the next one first */
  path: number[];
  /** km walked of the present step */
  gone: number;
}

let seed = 12345;
export const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const LEADS: UnitType[] = ['infantry', 'infantry', 'cavalry', 'artillery', 'engineer', 'mountain'];

/** two armies a nation: one in the capital, one in another province */
export function makeArmies(): Army[] {
  seed = 12345;
  return world.nations.flatMap((n, i) =>
    [0, 1].map((k) => ({
      id: i * 2 + k,
      owner: i,
      units: 3 + Math.floor(rnd() * 36),
      lead: LEADS[Math.floor(rnd() * LEADS.length)],
      at: k === 0 ? capitals[i] : n.provinces[Math.floor(rnd() * n.provinces.length)],
      path: [],
      gone: 0,
    })),
  );
}

/** the same armies as today's map takes them */
export function markers(armies: Army[]): ArmyMarker[] {
  return armies.map((a) => {
    const [x, y] = world.provinces[a.at].center;
    return { id: a.id, x, y, color: colors[a.owner], units: a.units, side: sides[a.owner], inBattle: false, anchor: a.at, lead: a.lead, far: false, boat: false, title: world.nations[a.owner].name };
  });
}

/** shortest way by land */
export function findPath(from: number, to: number): number[] {
  const dist = new Map<number, number>([[from, 0]]), prev = new Map<number, number>(), done = new Set<number>();
  for (;;) {
    let at = -1, best = Infinity;
    for (const [p, d] of dist) if (!done.has(p) && d < best) (at = p), (best = d);
    if (at === -1) return [];
    if (at === to) break;
    done.add(at);
    for (const l of world.provinces[at].links) {
      if (l.sea) continue;
      const d = best + l.km;
      if (d < (dist.get(l.to) ?? Infinity)) dist.set(l.to, d), prev.set(l.to, at);
    }
  }
  const path: number[] = [];
  for (let p = to; p !== from; p = prev.get(p)!) path.unshift(p);
  return path;
}

export interface NationLabel {
  text: string;
  x: number;
  y: number;
  size: number;
  angle: number;
}

const ringArea = (r: P[]) => {
  let v = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) v += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(v) / 2;
};

/** Where the nation names go: today's rule, shortened (the largest piece of land, its long axis, shrunk until it fits). */
export function nationLabels(): NationLabel[] {
  return world.nations.map((n) => {
    const pieces = n.outline.map((poly) => ({ poly, area: ringArea(poly[0]) })).sort((a, b) => b.area - a.area);
    const main = [pieces[0].poly];
    const axisOf = (shape: typeof main, area: number) => {
      const pts = interiorPoints(shape, Math.sqrt(area) / 14);
      return labelAxis(pts.length < 6 ? shape[0][0].map(([x, y]) => ({ x, y, w: 1 })) : pts);
    };
    let ax = axisOf(main, pieces[0].area);
    // a crescent (Norway) would lay its line across someone else's land: then the name goes on its biggest province
    const turn = (ax.angle * Math.PI) / 180;
    const onLand = [-4, -3, -2, -1, 0, 1, 2, 3, 4].filter((k) => insideShapes(main, ax.x + Math.cos(turn) * ax.sdMajor * 0.35 * k, ax.y + Math.sin(turn) * ax.sdMajor * 0.35 * k)).length;
    if (onLand < 7) {
      const big = n.provinces.flatMap((p) => world.provinces[p].shape).map((poly) => ({ poly, area: ringArea(poly[0]) })).sort((a, b) => b.area - a.area)[0];
      ax = axisOf([big.poly], big.area);
    }
    const long = ax.sdMajor > ax.sdMinor * 1.5;
    const angle = long && Math.abs(ax.angle) >= 6 ? ax.angle : 0;
    const room = long ? ax.sdMajor * 3.1 : ax.sdMajor * 2.95;
    const chars = Math.max(3, n.name.length);
    let size = Math.max(40, Math.min(600, room / chars, (long ? ax.sdMinor * 3.1 : room) * 0.5));
    const r = (angle * Math.PI) / 180;
    const fits = (s: number) => {
      const half = chars * s * 0.42;
      let hits = 0;
      for (let k = -4; k <= 4; k++) if (insideShapes(main, ax.x + (Math.cos(r) * half * k) / 4, ax.y + (Math.sin(r) * half * k) / 4)) hits++;
      return hits >= 8;
    };
    for (let i = 0; i < 6 && size > 40 && !fits(size); i++) size = Math.max(40, size * 0.8);
    return { text: n.name.toUpperCase(), x: ax.x, y: ax.y, size, angle };
  });
}
