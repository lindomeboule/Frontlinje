import { railPercent } from './buildings';
import { HERO_PERCENT, EVENTS_PER_NATION, MAX_EVENTS, RIVER_ROUNDS, RIVER_STEP_PERCENT, SPEED_M_PER_STEP, FORCED_LOSS_PERCENT, FORCED_LOSS_STEPS, FORCED_PACE_PERCENT } from './balance';
import { beginWar } from './diplomacy';
import { areAtWar, canEnter, mayStep, mayStrike, trainMayEnter } from './relations';
import { isHolding } from './march';
import { bridged, crossesRiver } from './rivers';
import { fleetSpeed, portSpeed, sailKm } from './sea';
import { joinAtRally } from './rally';
import { isPaved, type Route } from './tracks';
import { LAND_UNIT_TYPES, landUnits, type Army, type GameEvent, type GameState } from './types';

export function pushEvent(state: GameState, e: GameEvent): void {
  state.events.push(e);
  const cap = Math.max(MAX_EVENTS, state.nations.length * EVENTS_PER_NATION);
  if (state.events.length > cap) state.events.splice(0, state.events.length - cap);
}

const forcedPace = (army: Army, speed: number): number => Math.floor((speed * (army.forced ? FORCED_PACE_PERCENT : 100) * (army.hero === 'falk' ? HERO_PERCENT.falk : 100)) / 10000);

/** A step of forced marching: after every quarter of a day of it the army is a little weaker, but never wiped out by it. */
function wear(army: Army): void {
  army.forcedSteps = (army.forcedSteps ?? 0) + 1;
  if (army.forcedSteps < FORCED_LOSS_STEPS) return;
  delete army.forcedSteps;
  for (const t of LAND_UNIT_TYPES) if (army.hp[t] > 1) army.hp[t] -= Math.min(army.hp[t] - 1, Math.ceil((army.hp[t] * FORCED_LOSS_PERCENT) / 100));
}

/** An army marches at the pace of its slowest land unit type; ships add nothing, and an army of ships alone cannot march. */
export function armySpeed(army: Army): number {
  let speed = Infinity;
  for (const t of LAND_UNIT_TYPES) if (army.hp[t] > 0) speed = Math.min(speed, SPEED_M_PER_STEP[t]);
  return speed === Infinity ? 0 : forcedPace(army, speed);
}

/** Length in metres of the road between two neighbouring provinces. */
export function roadM(state: GameState, from: number, to: number): number {
  const edge = state.provinces[from].neighbors.find((e) => e.to === to);
  return edge ? edge.km * 1000 : 0;
}

/** How the army marches its step number `i` (0 = the one it is on); old armies have no routes: road. */
export function routeAt(army: Army, i: number): Route {
  return army.routes?.[i] ?? 'road';
}

/**
 * Metres a step between two neighbouring provinces needs (a track runs as long as the road; a voyage is the straight line between the
 * two centres). A river on the way makes it half
 * as long again, unless the army has engineers enough to bridge it.
 */
export function stepM(state: GameState, army: Army, from: number, to: number, route: Route): number {
  // a voyage has no link between the two ports: its length is the straight line between their centres
  if (route === 'sail') return sailKm(state.provinces[from].center, state.provinces[to].center) * 1000;
  const m = roadM(state, from, to);
  if (m > 0 && crossesRiver(state, from, to) && !bridged(army)) return Math.round((m * RIVER_STEP_PERCENT) / 100);
  return m;
}

/** Pace on a track: mountain troops keep their road pace, everyone else goes at half; the slowest land type present decides. */
export function trackSpeed(army: Army): number {
  let speed = Infinity;
  for (const t of LAND_UNIT_TYPES)
    if (army.hp[t] > 0) speed = Math.min(speed, t === 'mountain' ? SPEED_M_PER_STEP[t] : Math.floor(SPEED_M_PER_STEP[t] / 2));
  return speed === Infinity ? 0 : forcedPace(army, speed);
}

/** Metres an army covers per step on a route: a track is half the pace (mountain troops keep theirs) and no railway helps it. */
export function stepSpeed(state: GameState, army: Army, route: Route): number {
  // ships sail at their own pace, whatever walks aboard
  if (route === 'sail') return fleetSpeed(army.hp, army.hero, portSpeed(state.provinces[army.at], army.owner));
  // a paved track is a road in all but name: road pace, and still no railway
  if (route === 'track') return isPaved(state.paved, army.at, army.path[0]) ? armySpeed(army) : trackSpeed(army);
  // a return goes at the pace of its road, whatever railway lies behind it
  if (army.returning) return armySpeed(army);
  const from = state.provinces[army.at];
  const rail = from.owner === army.owner && railPercent(from);
  return rail ? Math.floor((armySpeed(army) * rail) / 100) : armySpeed(army);
}

/** Somebody it is at war with is on the same road, on the way here from the town it is about to enter. Two who mean to attack each other's countries are at war from now on. */
function meetsFoe(state: GameState, army: Army, route: Route): boolean {
  const strikes = (x: Army, y: Army) => x.sneak?.includes(y.owner) === true && mayStrike(state, x.owner, y.owner);
  for (const o of state.armies) {
    if (o.owner === army.owner || o.at !== army.path[0] || o.path[0] !== army.at || routeAt(o, 0) !== route) continue;
    if (areAtWar(state, army.owner, o.owner)) return true;
    const by = strikes(army, o) ? army : strikes(o, army) ? o : null;
    if (!by) continue;
    beginWar(state, by.owner, by === army ? o.owner : army.owner, true);
    return true;
  }
  return false;
}

export function moveArmies(state: GameState): void {
  /** new troops that have come to where they gather */
  const gathered: Army[] = [];
  for (const army of state.armies) {
    // no march left (it was sent home, say): the place it was to stop at is forgotten
    if (army.path.length === 0) {
      delete army.stopM;
      delete army.sneak;
      delete army.retreating;
      if (army.rallying) gathered.push(army); // its way was cut off, or it is there already
    }
    if (army.inBattle || army.path.length === 0) continue;
    // the land ahead has closed (changed owner or relation) since the march began: stop on this side
    if (!mayStep(state, army, army.path[0]) || (army.hp.train > 0 && !trainMayEnter(state.provinces[army.path[0]], army.owner))) {
      army.path = [];
      army.routes = [];
      army.progressM = 0;
      delete army.returning;
      // and if the land it is leaving has closed too, it may not stay: back to its capital
      if (!canEnter(state, army.owner, army.at)) army.at = state.nations[army.owner].capital;
      pushEvent(state, { tick: state.tick, type: 'arrived', nation: army.owner, army: army.id, province: army.at });
      continue;
    }
    delete army.surprise; // it has moved on
    delete army.work; // and left its work
    delete army.dugIn; // and its cover
    delete army.apart;
    delete army.patrol;
    delete army.riverRounds;
    const route = routeAt(army, 0);
    // nothing in it can march (its land units are gone, ships alone cannot): it stops where it left, not stuck on the way
    if (route !== 'sail' && armySpeed(army) === 0) {
      army.path = [];
      army.routes = [];
      army.progressM = 0;
      delete army.returning;
      continue;
    }
    if (isHolding(army)) continue;
    if (army.forced && route !== 'sail') wear(army);
    army.progressM += stepSpeed(state, army, route);
    // told to stop part of the way: it stands and holds the road
    if (army.path.length === 1 && army.stopM !== undefined) {
      army.progressM = Math.min(army.progressM, army.stopM);
      continue;
    }
    const length = stepM(state, army, army.at, army.path[0], route);
    if (army.progressM < length) continue;
    // an enemy is coming the other way on this road: they are not to slip past each other in one long step, so it stops before the town and they fight
    if (route !== 'sail' && meetsFoe(state, army, route)) {
      army.progressM = Math.max(0, length - 1);
      continue;
    }
    // the way back ends with its one step; a later march is an ordinary march
    const wasReturning = army.returning === true;
    delete army.returning;
    delete army.retreating;
    const crossed = route !== 'sail' && crossesRiver(state, army.at, army.path[0]);
    const paved = route === 'track' && isPaved(state.paved, army.at, army.path[0]);
    const left = army.at;
    army.at = army.path.shift()!;
    army.routes?.shift();
    army.progressM = 0;
    // it has come without a word: from now on there is war
    const owner = state.provinces[army.at].owner;
    const struck = army.sneak?.includes(owner) === true && mayStrike(state, army.owner, owner);
    if (struck) beginWar(state, army.owner, owner, true);
    // ships without troops have no business in an enemy port: they have shown the flag, and turn for home
    if (route === 'sail' && landUnits(army) === 0 && areAtWar(state, army.owner, state.provinces[army.at].owner)) {
      const own = (id: number) => state.provinces[id].owner === army.owner;
      army.path = [own(left) ? left : (state.provinces[army.at].sails ?? []).find(own) ?? left];
      army.routes = ['sail'];
      continue;
    }
    // an enemy army standing here blocks the way: stop and fight
    if (state.armies.some((o) => o.at === army.at && o.path.length === 0 && areAtWar(state, o.owner, army.owner)))
      army.path = [];
    // the border ahead has closed since the march began: stop here
    if (army.path.length && (!mayStep(state, army, army.path[0]) || (army.hp.train > 0 && !trainMayEnter(state.provinces[army.path[0]], army.owner)))) army.path = [];
    if (army.path.length === 0) {
      army.routes = [];
      delete army.sneak;
      if (struck || (route === 'track' && !wasReturning && !paved)) army.surprise = true;
      if (crossed && !bridged(army)) army.riverRounds = RIVER_ROUNDS;
      if (army.rallying) gathered.push(army);
      else pushEvent(state, { tick: state.tick, type: 'arrived', nation: army.owner, army: army.id, province: army.at });
    }
  }
  if (gathered.length) joinAtRally(state, gathered);
}
