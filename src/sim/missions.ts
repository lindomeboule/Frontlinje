// Secret missions: every player gets a goal of their own at the start and points for reaching it, once and for good.
// Only its owner knows it (see viewFor) until it is done; then everyone hears of it.
import { MISSION_POINTS } from './balance';
import { pushEvent } from './movement';
import { alliesOf } from './relations';
import { regionStandings } from './regions';
import { randInt } from './rng';
import { countedUnits } from './levy';
import { eraOf } from '../world/scenarios';
import { hasBuilding } from '../world/eras';
import { type Building, type GameState, type Mission, type NationId, type Province } from './types';

/** a region with more provinces than this left to take is nobody's mission */
const REGION_MOST_LEFT = 10;
/** among how many of the nearest regions and capitals the mission is drawn */
const NEAREST = 4;
/** the buildings a mission can ask for, and how many of them */
const BUILD: [Building, number][] = [['fortress', 5], ['factory', 6], ['barracks', 6], ['airfield', 4], ['railway', 6]];
/** provinces more than the country starts with */
const LAND_MORE = 10;
const ARMY_UNITS = 60;

type Land = Pick<Province, 'owner' | 'region' | 'buildings'>;

/** how far a nation has come with a mission: [has, needs] */
export function missionProgress(provinces: readonly Land[], nation: NationId, units: number, m: Mission): [number, number] {
  const count = (is: (p: Land) => boolean) => provinces.reduce((n, p) => n + (p.owner === nation && is(p) ? 1 : 0), 0);
  switch (m.kind) {
    case 'region': return [count((p) => p.region === m.region), provinces.reduce((n, p) => n + (p.region === m.region ? 1 : 0), 0)];
    case 'capital': return [provinces[m.province]?.owner === nation ? 1 : 0, 1];
    case 'build': return [count((p) => p.buildings.includes(m.building)), m.count];
    case 'land': return [count(() => true), m.count];
    case 'army': return [units, m.count];
  }
}

const unitsOf = (state: GameState, nation: NationId): number => Math.floor(state.armies.reduce((n, a) => n + (a.owner === nation ? countedUnits(state, a) : 0), 0));

export function missionDone(state: GameState, nation: NationId, m: Mission): boolean {
  const [has, needs] = missionProgress(state.provinces, nation, unitsOf(state, nation), m);
  return has >= needs;
}

/** Draws a mission for a nation that has none, if the game is played with cards. The game's own dice are left alone. */
export function giveMission(state: GameState, nation: NationId): void {
  const self = state.nations[nation];
  if (!state.rules.cards || !self?.alive || self.mission) return;
  const dice = { rng: (state.seed ^ Math.imul(nation + 1, 0x9e3779b1)) >>> 0 };
  const home = state.provinces[self.capital].center;
  const km = (p: Province) => Math.hypot(p.center[0] - home[0], p.center[1] - home[1]);
  const pick = <T>(list: readonly T[]): T => list[randInt(dice, 0, list.length - 1)];

  const nearest = new Map<number, number>();
  for (const p of state.provinces) if (p.region !== undefined && !p.out) nearest.set(p.region, Math.min(nearest.get(p.region) ?? Infinity, km(p)));
  const regions = [...regionStandings(state.provinces).values()]
    .filter((r) => { const left = r.size - (r.owned.get(nation) ?? 0); return left > 0 && left <= REGION_MOST_LEFT; })
    .sort((a, b) => nearest.get(a.region)! - nearest.get(b.region)! || a.region - b.region)
    .slice(0, NEAREST);
  const allies = alliesOf(state, nation);
  // of the countries the computer leads: a player should not be marked out from the first day
  const capitals = state.nations
    .filter((n) => n.alive && n.id !== nation && !n.isHuman && !allies.includes(n.id))
    .map((n) => state.provinces[n.capital])
    .sort((a, b) => km(a) - km(b) || a.id - b.id)
    .slice(0, NEAREST);
  const [building, count] = pick(BUILD.filter(([b]) => hasBuilding(eraOf(state.map), b)));
  const land = state.provinces.reduce((n, p) => n + (p.owner === nation ? 1 : 0), 0);

  // to hold a region is the most fun to guess at: it comes up twice as often as the others
  const draws: Mission[] = [
    ...(regions.length ? [{ kind: 'region', region: pick(regions).region }, { kind: 'region', region: pick(regions).region }] satisfies Mission[] : []),
    ...(capitals.length ? [{ kind: 'capital', province: pick(capitals).id }] satisfies Mission[] : []),
    { kind: 'build', building, count },
    { kind: 'land', count: land + LAND_MORE },
    { kind: 'army', count: ARMY_UNITS },
  ];
  const open = draws.filter((m) => !missionDone(state, nation, m));
  if (open.length) self.mission = pick(open);
}

/** Daily: whoever has reached the goal has done it for good, and everyone hears what it was. */
export function checkMissions(state: GameState): void {
  for (const n of state.nations) {
    if (!n.alive || !n.mission || n.missionDone !== undefined || !missionDone(state, n.id, n.mission)) continue;
    n.missionDone = state.tick;
    pushEvent(state, { tick: state.tick, type: 'mission', nation: n.id, mission: { ...n.mission } });
  }
}

export const missionPoints = (n: { missionDone?: number }): number => (n.missionDone === undefined ? 0 : MISSION_POINTS);
