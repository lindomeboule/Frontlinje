// What waits for a player in a game, told on its card on the home page: only what that player may know.
import { STEPS_PER_DAY } from '../sim/balance';
import type { GameState, NationId } from '../sim/types';

export interface GameNews {
  /** the provinces where the player's armies fight, or whose land is fought over */
  battles: string[];
  /** proposals waiting for an answer */
  proposals: number;
  /** real ms until the game day is over */
  nextDayMs: number;
}

/** `stepMs`: how long a step takes, `nextStepMs`: how long it is to the next one */
export function newsFor(state: GameState, nation: NationId, stepMs: number, nextStepMs: number): GameNews {
  const places = new Set<number>();
  for (const a of state.armies) if (a.inBattle && (a.owner === nation || state.provinces[a.at].owner === nation)) places.add(a.at);
  return {
    battles: [...places].sort((a, b) => a - b).map((p) => state.provinces[p].name),
    proposals: state.proposals.filter((p) => p.to === nation && !p.rejected && p.expires > state.tick).length,
    nextDayMs: Math.max(0, nextStepMs) + (STEPS_PER_DAY - 1 - (state.tick % STEPS_PER_DAY)) * stepMs,
  };
}
