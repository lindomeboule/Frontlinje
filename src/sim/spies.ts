// Spies: a country keeps a few, each in another country with a mission, or at home as a guard. Once a day every spy abroad may be
// caught, the likelier the more guards there are; the others do their work. What spies see is shown by the view (see view.ts).
import { GUARD_RISK, SABOTAGE_PERCENT, SPY_MORALE, SPY_RISK, SPY_TRAVEL_STEPS } from './balance';
import { wreck } from './drones';
import { pushEvent } from './movement';
import { areAtWar, remember } from './relations';
import { OPINION_SPY } from './balance';
import { randInt } from './rng';
import type { GameState, Nation, NationId, Spy, SpyMission } from './types';

export const MISSIONS: readonly SpyMission[] = ['watch', 'books', 'sabotage', 'unrest'];
/** the missions that hurt: only against a country one is at war with */
export const isHostile = (m: SpyMission): boolean => m === 'sabotage' || m === 'unrest';
/** at work: there, and no longer on the way */
export const spyReady = (s: Spy, tick: number): boolean => s.ready <= tick;

export const guardsOf = (state: Pick<GameState, 'nations' | 'tick'>, nation: NationId): number =>
  (state.nations[nation]?.spies ?? []).filter((s) => s.at === nation && spyReady(s, state.tick)).length;
/** the chance in percent that a spy on this mission is caught in a day, with so many guards */
export const spyRisk = (mission: SpyMission, guards: number): number => Math.min(95, SPY_RISK[mission] + guards * GUARD_RISK);

export function setSpies(n: Nation, spies: Spy[]): void {
  if (spies.length) n.spies = spies;
  else delete n.spies;
}

/** Sends a new spy, or gives one another country or mission. The order has been checked. */
export function placeSpy(state: GameState, n: Nation, id: number | undefined, at: NationId, mission: SpyMission): void {
  const spies = n.spies ?? [], old = spies.find((s) => s.id === id);
  if (!old) return setSpies(n, [...spies, { id: spies.reduce((m, s) => Math.max(m, s.id), 0) + 1, at, mission, ready: state.tick + (at === n.id ? 0 : SPY_TRAVEL_STEPS) }]);
  // only another country takes a journey; the way home does too
  if (old.at !== at) old.ready = state.tick + SPY_TRAVEL_STEPS;
  old.at = at;
  old.mission = mission;
}

/** Once a day: spies are caught, or carry out their missions. */
export function dailySpies(state: GameState): void {
  for (const n of state.nations) {
    if (!n.spies) continue;
    if (!n.alive) {
      delete n.spies;
      continue;
    }
    const left: Spy[] = [];
    for (const s of n.spies) {
      left.push(s);
      if (s.at === n.id) continue;
      const target = state.nations[s.at];
      if (!target?.alive) {
        // nothing more to see there: it goes home and stands guard
        s.at = n.id;
        s.ready = state.tick + SPY_TRAVEL_STEPS;
        continue;
      }
      // peace has been made since it was sent
      if (isHostile(s.mission) && !areAtWar(state, n.id, target.id)) s.mission = 'watch';
      if (!spyReady(s, state.tick)) continue;
      const event = { tick: state.tick, type: 'spy' as const, nation: n.id, target: target.id, mission: s.mission };
      if (randInt(state, 1, 100) <= spyRisk(s.mission, guardsOf(state, target.id))) {
        left.pop();
        remember(state, target.id, n.id, OPINION_SPY);
        pushEvent(state, { ...event, what: 'caught' });
        continue;
      }
      if (!isHostile(s.mission)) continue;
      const land = state.provinces.filter((p) => p.owner === target.id && (s.mission === 'unrest' || p.buildings.length > 0));
      if (!land.length || (s.mission === 'sabotage' && randInt(state, 1, 100) > SABOTAGE_PERCENT)) continue;
      const p = land[randInt(state, 0, land.length - 1)];
      const building = s.mission === 'sabotage' ? wreck(state, p) : undefined;
      if (!building) p.morale = Math.max(0, p.morale - SPY_MORALE);
      const where = { province: p.id, ...(building ? { building } : {}) };
      pushEvent(state, { ...event, what: 'done', ...where });
      // the country itself learns what happened, but not who did it
      pushEvent(state, { tick: state.tick, type: 'plot', nation: target.id, ...where });
    }
    setSpies(n, left);
  }
}
