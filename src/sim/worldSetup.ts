// A game on the real world map: every country is a nation and keeps its own provinces. The world data is
// passed in (it is precomputed at build time, see scripts/gen-world.mjs), so this module stays pure.
import { layoutOf, OUTSIDE_COLOR, worldOf, type MapId } from '../world/scenarios';
import { WORLD_MAP_VERSION, type World } from '../world/world';

/** percent of the usual yield by the number of provinces a nation starts with: 8 × 150 and 10 × 120 come to as much as 12 (a little over, for the rounding) */
const RICH: Record<number, number> = { 8: 150, 10: 125 };
/** on the other maps countries have anything from six to eighty provinces: what each yields is set so that all begin about equal */
export const richOn = (provinces: number): number => (provinces < 8 ? 100 : Math.max(20, Math.min(150, Math.round(1200 / provinces))));
import { CONQUEST_RULES, LEVY_START, RESOURCE_ODDS, START_MORALE, START_STOCK, START_UNITS, UNIT_HP } from './balance';
import { giveMission } from './missions';
import { drawPlaces } from './places';
import { pairCount } from './relations';
import { randInt } from './rng';
import { START_STATECRAFT } from './statecraft';
import { noUnits, RESOURCES, type GameState, type MatchRules, type Nation, type NationId, type Province, type Resource, type Terrain } from './types';

/** The nations' colours: clear enough to tell neighbours apart, soft enough for names and troops to stand out on them. */
export const NATION_PALETTE = [
  '#839a35', // olive
  '#dba42c', // amber
  '#a04858', // wine
  '#4a7fae', // blue
  '#bd6a35', // terracotta
  '#8dbb74', // light green
  '#7f5a96', // plum
  '#d2ab74', // sand
  '#3a8c79', // teal
  '#d1899a', // rose
] as const;
/** the muted colours games had before, in the same order */
const OLD_PALETTE = ['#6f7b45', '#b48a3e', '#7c3530', '#536a7e', '#8c5c3b', '#859066', '#6d4c5f', '#a67b4f', '#4f6b5a', '#9a6a6a'];
/** a game from before the colours were made clearer gets the new one of the same kind; a player's own colour is left alone */
export const clearColor = (c: string): string => NATION_PALETTE[OLD_PALETTE.indexOf(c)] ?? c;

/**
 * A colour per nation such that nations sharing a land border differ. Greedy, most-connected first,
 * starting each nation at a different place in the palette so the map does not run to one colour.
 */
export function colorNations(world: World, owners: readonly number[] = world.provinces.map((p) => p.nation)): string[] {
  const n = world.nations.length;
  const around: Set<number>[] = world.nations.map(() => new Set());
  for (const p of world.provinces)
    for (const l of p.links) {
      const own = owners[p.id], other = owners[l.to];
      if (own >= 0 && other >= 0 && other !== own && !l.sea) around[own].add(other);
    }
  const order = [...Array(n).keys()].sort((a, b) => around[b].size - around[a].size || a - b);
  const color = new Array<number>(n).fill(-1);
  for (const id of order) {
    const taken = new Set([...around[id]].map((o) => color[o]));
    // two that nearly meet, or meet across a small country, look like one if they are alike: avoided where there are colours enough
    const close = new Set([...around[id]].flatMap((o) => [...around[o]]).filter((o) => o !== id).map((o) => color[o]));
    const free = NATION_PALETTE.map((_, k) => (id * 3 + k) % NATION_PALETTE.length).filter((c) => !taken.has(c));
    color[id] = free.find((c) => !close.has(c)) ?? free[0] ?? -1;
    if (color[id] === -1) color[id] = id % NATION_PALETTE.length;
  }
  return color.map((c) => NATION_PALETTE[c]);
}

export interface WorldGameOptions {
  seed: number;
  /** the nation a person plays, or null for a game of computers only */
  human: NationId | null;
  rules?: MatchRules;
  /** the map to play on; `world` is then the one it lies on (`worldOf`) */
  map?: MapId;
}

/** sea crossings take twice as long as the same distance over land */
export const SEA_KM_FACTOR = 2;

function ringArea(r: number[][]): number {
  let v = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) v += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(v) / 2;
}

function pickResource(state: { rng: number }, terrain: Terrain): Resource {
  let roll = randInt(state, 1, 100);
  for (const r of RESOURCES) {
    if (roll <= RESOURCE_ODDS[terrain][r]) return r;
    roll -= RESOURCE_ODDS[terrain][r];
  }
  return 'food';
}

export function createWorldGame(world: World, opts: WorldGameOptions): GameState {
  const seed = opts.seed >>> 0;
  const rng = { rng: seed };
  const map = opts.map === 'world' ? undefined : opts.map, layout = world === worldOf(map) ? layoutOf(map) : null;
  // coastline points: a province is on the coast when its outline runs along the land's outline
  const coastline = new Set<string>();
  for (const poly of world.land) for (const [x, y] of poly[0]) coastline.add(`${x},${y}`);

  const rich = (size: number): { rich?: number } => {
    const r = map ? richOn(size) : RICH[size];
    return r && r !== 100 ? { rich: r } : {};
  };
  const provinces: Province[] = world.provinces.map((wp) => {
    let onCoast = 0;
    for (const poly of wp.shape) for (const [x, y] of poly[0]) if (coastline.has(`${x},${y}`)) onCoast++;
    const byTheSea = onCoast >= 2 || wp.links.some((l) => l.sea);
    let terrain: Terrain = 'coast';
    if (!byTheSea) {
      const roll = randInt(rng, 1, 100);
      terrain = roll <= 50 ? 'plain' : roll <= 80 ? 'forest' : 'mountain';
    }
    const mainland = wp.shape.reduce((a, b) => (ringArea(b[0]) > ringArea(a[0]) ? b : a))[0];
    return {
      id: wp.id,
      name: wp.name,
      center: [Math.round(wp.center[0]), Math.round(wp.center[1])],
      polygon: mainland.map(([x, y]) => [x, y] as [number, number]),
      neighbors: wp.links.map((l) => ({
        to: l.to,
        km: Math.max(1, Math.round(l.sea ? l.km * SEA_KM_FACTOR : l.km)),
        ...(l.track ? { track: true as const } : {}),
        ...(l.river ? { river: true as const } : {}),
        ...(l.sea ? { sea: true as const } : {}),
      })),
      terrain,
      owner: layout && layout.owners[wp.id] < 0 ? layout.nowhere : (layout?.owners[wp.id] ?? wp.nation),
      morale: START_MORALE,
      resource: pickResource(rng, terrain),
      buildings: [],
      construction: null,
      recruiting: null,
      ...(wp.sails ? { sails: [...wp.sails] } : {}),
      ...(layout && layout.owners[wp.id] < 0 ? { out: true as const } : {}),
      ...(layout && rich(layout.sizes[layout.owners[wp.id]] ?? 0)),
      ...(layout && layout.regions[wp.id] >= 0 ? { region: layout.regions[wp.id] } : {}),
    };
  });

  const colors = colorNations(world, layout?.owners);
  const plays = (id: number) => !layout || layout.sizes[id] > 0;
  const nations: Nation[] = world.nations.map((wn, id) => {
    // the capital is where the world map has it; without that, the province nearest the middle of the nation's land, weighted by area
    const own = layout ? world.provinces.filter((p) => layout.owners[p.id] === id) : wn.provinces.map((p) => world.provinces[p]);
    if (!own.length) own.push(world.provinces[wn.provinces[0]]);
    const area = own.reduce((s, p) => s + p.areaKm2, 0) || 1;
    const cx = own.reduce((s, p) => s + p.center[0] * p.areaKm2, 0) / area;
    const cy = own.reduce((s, p) => s + p.center[1] * p.areaKm2, 0) / area;
    const known = layout ? layout.capitals[id] : wn.capital;
    const capital = known !== undefined && (!plays(id) || !layout || layout.owners[known] === id) ? known : own.reduce((a, b) =>
      Math.hypot(b.center[0] - cx, b.center[1] - cy) < Math.hypot(a.center[0] - cx, a.center[1] - cy) ? b : a,
    ).id;
    return {
      id,
      name: layout?.names[id] ?? wn.name,
      color: plays(id) ? colors[id] : OUTSIDE_COLOR,
      capital,
      isHuman: id === opts.human && plays(id),
      alive: plays(id),
      stock: { ...START_STOCK },
      statecraft: { ...START_STATECRAFT },
    };
  });
  for (const n of nations) {
    if (!n.alive) continue;
    provinces[n.capital].buildings = ['barracks'];
    // nobody starts unable to feed an army
    if (!provinces.some((p) => p.owner === n.id && p.resource === 'food')) provinces[n.capital].resource = 'food';
  }

  const count = nations.length;
  const state: GameState = {
    version: 7,
    mapVersion: WORLD_MAP_VERSION,
    ...(map ? { map } : {}),
    seed,
    rng: rng.rng,
    tick: 0,
    width: world.width,
    height: world.height,
    provinces,
    nations,
    armies: nations.filter((n) => n.alive).map((n) => ({
      id: n.id,
      owner: n.id,
      hp: { ...noUnits(), infantry: START_UNITS * UNIT_HP.infantry },
      at: n.capital,
      path: [],
      progressM: 0,
      inBattle: false,
    })),
    nextArmyId: count,
    events: [],
    winner: null,
    relations: new Array(pairCount(count)).fill('peace'),
    peaceMade: new Array(pairCount(count)).fill(-1),
    proposals: [],
    nextProposalId: 0,
    opinion: nations.map(() => new Array<number>(count).fill(0)),
    rules: { ...(opts.rules ?? CONQUEST_RULES) },
    scores: [],
  };
  if (state.rules.levy) addGarrisons(state);
  if (state.rules.places) drawPlaces(state);
  for (const n of state.nations) if (n.isHuman) giveMission(state, n.id);
  return state;
}

/** a garrison in every province instead of one army in the capital; for a game that has not begun */
export function addGarrisons(state: GameState): void {
  state.rules.levy = true;
  for (const a of state.armies) a.hp.infantry = LEVY_START * UNIT_HP.infantry;
  for (const p of state.provinces) {
    if (p.out || !state.nations[p.owner]?.alive || state.armies.some((a) => a.at === p.id)) continue;
    state.armies.push({ id: state.nextArmyId++, owner: p.owner, hp: { ...noUnits(), infantry: LEVY_START * UNIT_HP.infantry }, at: p.id, path: [], progressM: 0, inBattle: false });
  }
}

/**
 * True for a game made on an older map: its version is older, or it has a different number of provinces or
 * nations than the world has now. Such a game cannot be shown on this map and is not played on.
 */
export function isOldMap(state: GameState, world: World = worldOf(state.map)): boolean {
  // a game from before the map version was stored has none: it is old only by its version or its counts
  if (state.mapVersion !== undefined && state.mapVersion !== WORLD_MAP_VERSION) return true;
  return (state.version as number) !== 7 || state.provinces.length !== world.provinces.length || state.nations.length !== world.nations.length;
}

/**
 * Old saves and stored matches keep the names and roads they were made with. When the state is a game on the
 * world map (same province and nation counts, ids unchanged), take the names, tracks, rivers, sea links and sailing reach from the world again.
 */
export function refreshFromWorld(state: GameState, world: World = worldOf(state.map)): void {
  if (state.provinces.length !== world.provinces.length || state.nations.length !== world.nations.length) return;
  const layout = world === worldOf(state.map) ? layoutOf(state.map) : null;
  state.provinces.forEach((p, i) => {
    p.name = world.provinces[i].name;
    // roads that have been added to the map since the game began
    for (const l of world.provinces[i].links)
      if (!p.neighbors.some((e) => e.to === l.to)) p.neighbors.push({ to: l.to, km: Math.max(1, Math.round(l.sea ? l.km * SEA_KM_FACTOR : l.km)) });
    // tracks, rivers and sea links are part of the world map: stored matches predate them
    for (const e of p.neighbors) {
      const link = world.provinces[i].links.find((l) => l.to === e.to);
      if (link?.track) e.track = true;
      else delete e.track;
      if (link?.river) e.river = true;
      else delete e.river;
      if (link?.sea) e.sea = true;
      else delete e.sea;
    }
    // so is each coast's sailing reach
    const sails = world.provinces[i].sails;
    if (sails) p.sails = [...sails];
    else delete p.sails;
    // and the region it lies in
    if (layout && layout.regions[i] >= 0) p.region = layout.regions[i];
    else delete p.region;
  });
  state.nations.forEach((n, i) => (n.name = layout?.names[i] ?? world.nations[i].name));
}
