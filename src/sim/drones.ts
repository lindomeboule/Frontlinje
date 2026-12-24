// Drones: small unmanned aircraft of 1918. One is built like a unit, waits in its province, and is spent on one flight at an
// enemy province, where it takes a level off a building, unless the air defence there shoots it down first.
import { levelOf, setLevel } from './buildings';
import { pushEvent } from './movement';
import { droneCaught, forgetSightings, planesArrive } from './planes';
import { areAtWar } from './relations';
import { randInt } from './rng';
import type { Building, Flight, GameState, NationId, Province, ProvinceId } from './types';

/** how far one flies, km, and how fast, metres a step */
export const DRONE_RANGE_KM = 800;
export const DRONE_M_PER_STEP = 48000;
/** the most a province keeps ready */
export const DRONES_MAX = 5;
/** percent of drones an air defence shoots down, by its level */
export const AIR_DEFENCE_PERCENT = [25, 50, 75, 90] as const;
/** morale lost where there is no building to hit */
export const DRONE_MORALE = 10;

type Placed = Pick<Province, 'center'>;
export const flightKm = (a: Placed, b: Placed): number => Math.round(Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]));
export const flightSteps = (a: Placed, b: Placed): number => Math.max(1, Math.ceil((flightKm(a, b) * 1000) / DRONE_M_PER_STEP));
export const inDroneRange = (a: Placed, b: Placed): boolean => flightKm(a, b) <= DRONE_RANGE_KM;
/** percent of the drones sent here that are shot down */
export const shotDownPercent = (p: Pick<Province, 'buildings' | 'levels'>): number => {
  const level = levelOf(p, 'airdefence');
  return level ? AIR_DEFENCE_PERCENT[level - 1] : 0;
};

export function launch(state: GameState, owner: NationId, from: ProvinceId, target: ProvinceId): void {
  const base = state.provinces[from], left = (base.drones ?? 0) - 1;
  if (left > 0) base.drones = left;
  else delete base.drones;
  const flight: Flight = { owner, from, target, left: state.tick, done: state.tick + flightSteps(base, state.provinces[target]) };
  state.flights = [...(state.flights ?? []), flight];
}

/** Takes a level off one of the buildings of a province, or the building itself at its first level. There must be one. */
export function wreck(state: GameState, p: Province): Building {
  const building = p.buildings[randInt(state, 0, p.buildings.length - 1)], level = levelOf(p, building);
  if (level > 1) setLevel(p, building, level - 1);
  else p.buildings = p.buildings.filter((b) => b !== building);
  return building;
}

/** The flights that have arrived. A drone is shot down, or a hit. One that finds peace, or land of its own, comes to nothing. */
export function resolveFlights(state: GameState): void {
  forgetSightings(state);
  if (!state.flights) return;
  const due = state.flights.filter((f) => f.done <= state.tick), rest = state.flights.filter((f) => f.done > state.tick);
  if (!due.length) return;
  if (rest.length) state.flights = rest;
  else delete state.flights;
  for (const f of due) {
    const p = state.provinces[f.target];
    if (f.planes) {
      if (state.nations[f.owner].alive) planesArrive(state, f);
      continue;
    }
    if (!state.nations[f.owner].alive || !areAtWar(state, f.owner, p.owner)) continue;
    const event = { tick: state.tick, type: 'drone' as const, nation: f.owner, target: p.owner, province: p.id };
    if (droneCaught(state, f.owner, p) || randInt(state, 1, 100) <= shotDownPercent(p)) {
      pushEvent(state, { ...event, result: 'shot' });
      continue;
    }
    if (!p.buildings.length) {
      p.morale = Math.max(0, p.morale - DRONE_MORALE);
      pushEvent(state, { ...event, result: 'hit' });
      continue;
    }
    pushEvent(state, { ...event, result: 'hit', building: wreck(state, p) });
  }
}
