// The join window, shared by the server (join and rejoin) and the client (lobby and the eliminated banner).
import { STEPS_PER_DAY } from '../sim/balance';

/** the last displayed game day ("Dag 20") on which a player may join or take a new nation */
export const JOIN_LAST_DAY = 20;

/**
 * Whether a match still takes players. The UI shows the 0-based day + 1, so displayed day 20 is
 * 0-based day 19 and the window shuts at 0-based day JOIN_LAST_DAY.
 */
export function joinOpen(status: 'waiting' | 'running' | 'over', tick: number): boolean {
  return status !== 'over' && Math.floor(tick / STEPS_PER_DAY) < JOIN_LAST_DAY;
}
