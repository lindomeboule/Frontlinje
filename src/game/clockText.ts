import type { Clock } from '../match/protocol';
import { STEPS_PER_DAY } from '../sim/balance';

const MINUTES_PER_STEP = (24 * 60) / STEPS_PER_DAY;
const pad = (n: number): string => String(n).padStart(2, '0');

/** "3:59:12", or "4:05" under an hour */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/**
 * The match clock for the top bar, e.g. 'Day 12 · new day in 1:20:05 · last day 80': real time runs down, and at zero a day has passed.
 * `short`: for a phone, where the date stands beside it.
 * Days are counted from 1 for people; the match ends when `lastDay` days have run.
 */
export function clockText(clock: Clock, now: number, short = false): string {
  const day = Math.floor(clock.tick / STEPS_PER_DAY);
  const ends = clock.lastDay > 0;
  if (ends && day >= clock.lastDay) return `Day ${clock.lastDay} · match over`;

  const inDay = clock.tick % STEPS_PER_DAY;
  const parts = short ? [] : [`Day ${day + 1}`];
  const lastOne = ends && day + 1 === clock.lastDay;

  if (clock.nextStepAt <= 0) parts.push('clock stopped');
  else {
    const stepsLeft = STEPS_PER_DAY - inDay;
    const left = Math.max(0, clock.nextStepAt - now) + (stepsLeft - 1) * clock.stepMs;
    parts.push(`${lastOne ? 'ends' : 'new day'} in ${countdown(left)}`);
  }
  if (ends && !lastOne && !short) parts.push(`last day ${clock.lastDay}`);
  return parts.join(' · ');
}

/** "14:20": the time of the game day */
export const hourText = (tick: number): string => `${String(Math.floor((tick % 144) / 6)).padStart(2, '0')}:${tick % 6}0`;
