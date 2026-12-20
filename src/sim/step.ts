import { moveArmies } from './movement';
import type { GameState } from './types';

/** Advance the game by one step (10 game minutes). */
export function step(state: GameState): void {
  if (state.winner !== null) return;
  moveArmies(state);
  state.tick += 1;
}
