// Leaving a battle before it is lost: an army gets away to friendly land next to it, and pays for it.
import { RETREAT_LOSS_PERCENT } from './balance';
import { countUnits, noteAway, noteLoss } from './battles';
import { routeAt, stepM } from './movement';
import { areAtWar, canEnter, trainMayEnter } from './relations';
import { LAND_UNIT_TYPES, landUnits, type Army, type GameState, type ProvinceId } from './types';

/** Where an army in battle would retreat to: back along the road it is on, or to the nearest friendly neighbour, its own land first. Null: no way out. */
export function retreatTo(state: GameState, army: Army): ProvinceId | null {
  if (!state.rules.retreat || !army.inBattle || army.retreating || landUnits(army) === 0) return null;
  const free = (p: ProvinceId): boolean => {
    const land = state.provinces[p];
    return canEnter(state, army.owner, p) && !areAtWar(state, army.owner, land.owner) && !(army.hp.train > 0 && !trainMayEnter(land, army.owner))
      && !state.armies.some((o) => o.at === p && o.path.length === 0 && areAtWar(state, o.owner, army.owner));
  };
  if (army.path.length) return routeAt(army, 0) !== 'sail' && free(army.at) ? army.at : null;
  const own = (p: ProvinceId) => Number(state.provinces[p].owner === army.owner);
  const ways = state.provinces[army.at].neighbors.filter((e) => !e.sea && free(e.to)).sort((a, b) => own(b.to) - own(a.to) || a.km - b.km || a.to - b.to);
  return ways[0]?.to ?? null;
}

/** The army breaks off and goes; the enemy strikes at its back. It takes no other orders until it is there. */
export function retreat(state: GameState, army: Army, to: ProvinceId): void {
  const before = countUnits(army);
  for (const t of LAND_UNIT_TYPES) if (army.hp[t] > 1) army.hp[t] -= Math.min(army.hp[t] - 1, Math.ceil((army.hp[t] * RETREAT_LOSS_PERCENT) / 100));
  noteLoss(state, army, before);
  noteAway(state, army);
  if (army.path.length) {
    // round on the road, with the way it has come still to go
    const route = routeAt(army, 0), length = stepM(state, army, army.at, army.path[0], route);
    army.at = army.path[0];
    army.routes = [route];
    army.progressM = Math.max(0, length - army.progressM);
  } else {
    army.routes = ['road'];
    army.progressM = 0;
  }
  army.path = [to];
  army.inBattle = false;
  army.returning = true;
  army.retreating = true;
  for (const k of ['dugIn', 'work', 'bombard', 'patrol', 'stopM', 'sneak', 'surprise', 'riverRounds', 'met', 'rallying'] as const) delete army[k];
}
