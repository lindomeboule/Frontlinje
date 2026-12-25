import { STEPS_PER_DAY } from './balance';
import { resolveCombat } from './combat';
import { resolveFlights } from './drones';
import { resolveConquest } from './conquest';
import { cleanProposals, dailyDiplomacy } from './diplomacy';
import { dailyUpdate, finishWork, trickle } from './economy';
import { earnSlots, tendHeroes } from './heroes';
import { dailySpies } from './spies';
import { settleMarket } from './market';
import { joinStanding } from './join';
import { raiseLevy } from './levy';
import { moveArmies } from './movement';
import { resolveBombard } from './sea';
import { scoreDay } from './score';
import { checkMissions } from './missions';
import { drawDayEvent } from './today';
import { dailyService } from './veterans';
import { finishArmyWork } from './works';
import type { GameState } from './types';

/** Advance the game by one step (10 game minutes). */
export function step(state: GameState): void {
  if (state.winner !== null) return;
  moveArmies(state);
  resolveCombat(state);
  resolveBombard(state);
  resolveConquest(state);
  joinStanding(state);
  state.tick += 1;
  tendHeroes(state);
  if (state.winner === null) {
    trickle(state);
    finishWork(state);
    raiseLevy(state);
    finishArmyWork(state);
    resolveFlights(state);
  }
  cleanProposals(state);
  if (state.winner === null && state.tick % STEPS_PER_DAY === 0) {
    dailyUpdate(state);
    dailySpies(state);
    earnSlots(state);
    dailyService(state);
    settleMarket(state);
    dailyDiplomacy(state);
    checkMissions(state);
    drawDayEvent(state);
    if (state.rules.victory === 'score') scoreDay(state);
  }
}
