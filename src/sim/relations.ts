import type { GameState, NationId } from './types';

/** Stage 1: every nation is at war with every other. Diplomacy (stage 3) changes this one function. */
export function areAtWar(_state: GameState, a: NationId, b: NationId): boolean {
  return a !== b;
}
