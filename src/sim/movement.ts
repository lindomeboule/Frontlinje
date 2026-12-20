import { EVENTS_PER_NATION, MAX_EVENTS, RAILWAY_SPEED, SPEED_M_PER_STEP } from './balance';
import { areAtWar, canEnter } from './relations';
import { UNIT_TYPES, type Army, type GameEvent, type GameState } from './types';

export function pushEvent(state: GameState, e: GameEvent): void {
  state.events.push(e);
  const cap = Math.max(MAX_EVENTS, state.nations.length * EVENTS_PER_NATION);
  if (state.events.length > cap) state.events.splice(0, state.events.length - cap);
}

/** An army moves at the pace of its slowest unit type. */
export function armySpeed(army: Army): number {
  let speed = Infinity;
  for (const t of UNIT_TYPES) if (army.hp[t] > 0) speed = Math.min(speed, SPEED_M_PER_STEP[t]);
  return speed === Infinity ? 0 : speed;
}

/** Length in metres of the road between two neighbouring provinces. */
export function roadM(state: GameState, from: number, to: number): number {
  const edge = state.provinces[from].neighbors.find((e) => e.to === to);
  return edge ? edge.km * 1000 : 0;
}

export function moveArmies(state: GameState): void {
  for (const army of state.armies) {
    if (army.inBattle || army.path.length === 0) continue;
    // the land ahead has closed (changed owner or relation) since the march began: stop on this side
    if (!canEnter(state, army.owner, army.path[0])) {
      army.path = [];
      army.progressM = 0;
      // and if the land it is leaving has closed too, it may not stay: back to its capital
      if (!canEnter(state, army.owner, army.at)) army.at = state.nations[army.owner].capital;
      pushEvent(state, { tick: state.tick, type: 'arrived', nation: army.owner, army: army.id, province: army.at });
      continue;
    }
    const from = state.provinces[army.at];
    const rail = from.owner === army.owner && from.buildings.includes('railway') ? RAILWAY_SPEED : 1;
    army.progressM += armySpeed(army) * rail;
    if (army.progressM < roadM(state, army.at, army.path[0])) continue;
    army.at = army.path.shift()!;
    army.progressM = 0;
    // an enemy army standing here blocks the way: stop and fight
    if (state.armies.some((o) => o.at === army.at && o.path.length === 0 && areAtWar(state, o.owner, army.owner)))
      army.path = [];
    // the border ahead has closed since the march began: stop here
    if (army.path.length && !canEnter(state, army.owner, army.path[0])) army.path = [];
    if (army.path.length === 0)
      pushEvent(state, { tick: state.tick, type: 'arrived', nation: army.owner, army: army.id, province: army.at });
  }
}
