import type { Clock } from '../match/protocol';
import { STEPS_PER_DAY } from '../sim/balance';

const MINUTES_PER_STEP = (24 * 60) / STEPS_PER_DAY;
const pad = (n: number): string => String(n).padStart(2, '0');

/** "1 h 20 min", "3 h", "15 min"; at least 1 min */
function duration(ms: number): string {
  const total = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * The match clock for the top bar, e.g. 'Day 12, 14:30 · new day in 1 h 20 min · last day 80'.
 * `short`: for a phone, where the date stands beside it.
 * Days are counted from 1 for people; the match ends when `lastDay` days have run.
 */
export function clockText(clock: Clock, now: number, short = false): string {
  const day = Math.floor(clock.tick / STEPS_PER_DAY);
  const ends = clock.lastDay > 0;
  if (ends && day >= clock.lastDay) return `Day ${clock.lastDay} · match over`;

  const inDay = clock.tick % STEPS_PER_DAY;
  const minutes = inDay * MINUTES_PER_STEP;
  const parts = [`${short ? '' : `Day ${day + 1}, `}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`];
  const lastOne = ends && day + 1 === clock.lastDay;

  if (clock.nextStepAt <= 0) parts.push('clock stopped');
  else {
    const stepsLeft = STEPS_PER_DAY - inDay;
    const left = Math.max(0, clock.nextStepAt - now) + (stepsLeft - 1) * clock.stepMs;
    parts.push(`${lastOne ? 'ends' : 'new day'} in ${duration(left)}`);
  }
  if (ends && !lastOne && !short) parts.push(`last day ${clock.lastDay}`);
  return parts.join(' · ');
}

/** "14:20": the time of the game day */
export const hourText = (tick: number): string => `${String(Math.floor((tick % 144) / 6)).padStart(2, '0')}:${tick % 6}0`;
