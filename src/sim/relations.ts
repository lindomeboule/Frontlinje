import { OPINION_MAX, STEPS_PER_DAY } from './balance';
import type { Army, GameState, NationId, Province, ProvinceId, Relation, Team } from './types';

/** Place of the pair a, b (a !== b) in GameState.relations. */
export function pairIndex(count: number, a: NationId, b: NationId): number {
  const x = Math.min(a, b), y = Math.max(a, b);
  return x * count - (x * (x + 1)) / 2 + (y - x - 1);
}

/** Number of pairs among `count` nations. */
export const pairCount = (count: number): number => (count * (count - 1)) / 2;

export function relationOf(state: GameState, a: NationId, b: NationId): Relation | null {
  if (a === b) return null;
  return state.relations[pairIndex(state.nations.length, a, b)] ?? null;
}

export function setRelation(state: GameState, a: NationId, b: NationId, relation: Relation): void {
  if (a !== b) state.relations[pairIndex(state.nations.length, a, b)] = relation;
}

/** The tick a and b last made peace, -1 if never. */
export function peaceMadeAt(state: GameState, a: NationId, b: NationId): number {
  if (a === b) return -1;
  return state.peaceMade[pairIndex(state.nations.length, a, b)] ?? -1;
}

/** Whether the game is in the peace at its start, when nobody can go to war with a country that a player leads. */
export const startPeace = (g: Pick<GameState, 'tick' | 'rules'>): boolean => g.tick < (g.rules.peaceDays ?? 0) * STEPS_PER_DAY;

/** An army with an armoured train only runs between provinces of its own that have a railway. */
export const trainMayEnter = (p: Pick<Province, 'owner' | 'buildings'>, nation: NationId): boolean => p.owner === nation && p.buildings.includes('railway');

/** Only nations at war fight, block each other's marches and take each other's provinces. */
export function areAtWar(state: GameState, a: NationId, b: NationId): boolean {
  return relationOf(state, a, b) === 'war';
}

/** A nation's armies may enter its own land, enemy land and the land of nations that let them through. */
export function canEnter(state: GameState, nation: NationId, province: ProvinceId): boolean {
  const owner = state.provinces[province].owner;
  return owner === nation || relationOf(state, nation, owner) !== 'peace';
}

/** Whether a nation's army can be sent to attack this one without a declaration: they are at peace, and it is not a player's country in the peace at the start. */
export function mayStrike(state: GameState, nation: NationId, target: NationId): boolean {
  const t = state.nations[target];
  return !!t && t.alive && relationOf(state, nation, target) === 'peace' && !(t.isHuman && startPeace(state));
}

/** Where an army may go on: open land, or that of a country it means to attack. */
export function mayStep(state: GameState, army: Pick<Army, 'owner' | 'sneak'>, province: ProvinceId): boolean {
  const owner = state.provinces[province].owner;
  return canEnter(state, army.owner, province) || (army.sneak?.includes(owner) === true && mayStrike(state, army.owner, owner));
}

/** The tick until which a and b have promised each other peace; -1 when they have not. */
export function pactUntil(state: Pick<GameState, 'pacts' | 'tick'>, a: NationId, b: NationId): number {
  const x = Math.min(a, b), y = Math.max(a, b), p = state.pacts?.find((q) => q[0] === x && q[1] === y);
  return p && p[2] > state.tick ? p[2] : -1;
}

/** null as `until`: the promise is gone */
export function setPact(state: GameState, a: NationId, b: NationId, until: number | null): void {
  const x = Math.min(a, b), y = Math.max(a, b);
  const rest = (state.pacts ?? []).filter((q) => q[2] > state.tick && !(q[0] === x && q[1] === y));
  if (until !== null) rest.push([x, y, until]);
  if (rest.length) state.pacts = rest;
  else delete state.pacts;
}

/** in a game between teams: whether they are on the same side */
export const sameTeam = (g: { nations: readonly { team?: Team }[] }, a: NationId, b: NationId): boolean => a !== b && g.nations[a]?.team !== undefined && g.nations[a].team === g.nations[b]?.team;

export function alliesOf(state: GameState, nation: NationId): NationId[] {
  const allies: NationId[] = [];
  for (const n of state.nations) if (n.alive && relationOf(state, nation, n.id) === 'alliance') allies.push(n.id);
  return allies;
}

/** Change what `a` thinks of `b`, kept within -100..100. */
export function remember(state: GameState, a: NationId, b: NationId, change: number): void {
  if (a === b) return;
  const row = state.opinion[a];
  row[b] = Math.max(-OPINION_MAX, Math.min(OPINION_MAX, row[b] + change));
}

/**
 * When the border between a and b closes, armies of each standing in or heading into the other's
 * land are sent back to their own capital.
 */
/** Armies standing in a province that their nation may no longer enter go back to their own capital. */
export function sendHomeFrom(state: GameState, province: ProvinceId): void {
  for (const army of state.armies) {
    if (army.at !== province || army.path.length || canEnter(state, army.owner, province)) continue;
    army.at = state.nations[army.owner].capital;
    army.progressM = 0;
    army.inBattle = false;
    delete army.work;
    delete army.dugIn;
    delete army.patrol;
  }
}

export function sendHome(state: GameState, a: NationId, b: NationId): void {
  for (const army of state.armies) {
    const other = army.owner === a ? b : army.owner === b ? a : -1;
    if (other === -1) continue;
    // an army walking back keeps going to the province it came from while that is open to it
    if (army.returning && army.path.length && canEnter(state, army.owner, army.path[0])) continue;
    if (state.provinces[army.at].owner !== other) {
      // still on this side of the border: just stop the march into their land
      if (army.path.length > 0 && state.provinces[army.path[0]].owner === other) {
        army.path = [];
        army.routes = [];
        army.progressM = 0;
        delete army.returning;
      }
      continue;
    }
    army.at = state.nations[army.owner].capital;
    army.path = [];
    army.routes = [];
    army.progressM = 0;
    army.inBattle = false;
    delete army.returning;
    delete army.work;
    delete army.dugIn;
    delete army.patrol;
  }
}
