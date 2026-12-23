// The single-player game goes on while its page is closed, at the slow speeds: when the player comes back, what has been missed is played.
import { STEPS_PER_DAY } from '../sim/balance';
import { UI_SPEEDS, type Gear } from './loop';

const KEY = 'frontlinje.solo.clock';
/** game days it goes on without the player; then it waits */
export const SOLO_AWAY_DAYS = 3;
/** the faster speeds are for watching: they stand still when nobody does */
const GOES_ON: readonly Gear[] = [1, 2];

export interface SoloClock { at: number; gear: Gear | 0 }

/** the steps that have passed since the page was left */
export function missedSteps(clock: SoloClock | null, now: number): number {
  if (!clock || clock.gear === 0 || !GOES_ON.includes(clock.gear) || now <= clock.at) return 0;
  return Math.min(SOLO_AWAY_DAYS * STEPS_PER_DAY, Math.floor(((now - clock.at) * UI_SPEEDS[clock.gear]) / 600_000));
}

export function saveClock(gear: Gear | 0, now = Date.now()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: now, gear }));
  } catch {
    // without it the game stands still while the page is closed
  }
}

export function readClock(): SoloClock | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SoloClock | null;
    return c && Number.isFinite(c.at) && (c.gear === 0 || c.gear in UI_SPEEDS) ? c : null;
  } catch {
    return null;
  }
}
