// Times in the game are told as the player lives them: in real hours and minutes, at the speed the game runs now, like the
// clock at the top. The rules count in game hours; only the words on the screen are turned over here.
import { STEPS_PER_DAY } from '../sim/balance';

const HOUR = 3_600_000;
/** the usual pace, until a game says otherwise */
const USUAL_DAY = 4 * HOUR;
let dayMs = USUAL_DAY;

/** How long a game day takes in real time now. Set by the game on the screen, before anything in it is drawn. */
export function setDayLength(ms: number): void {
  dayMs = Number.isFinite(ms) && ms > 0 ? ms : USUAL_DAY;
}

/** the real time between two steps of the game, ms: how long an army is on its way from one place on the map to the next */
export const stepLength = (): number => dayMs / STEPS_PER_DAY;

const MINUTE = 60_000;
/** what comes in is told by the hour, or by the minute or the second when a day is over sooner than that */
const per = (): { ms: number; short: string; word: string } =>
  dayMs >= HOUR ? { ms: HOUR, short: '/h', word: 'an hour' } : dayMs >= 2 * MINUTE ? { ms: MINUTE, short: '/min', word: 'a minute' } : { ms: 1000, short: '/s', word: 'a second' };
export const rateUnit = (): string => per().short;
export const rateWord = (): string => per().word;
/** An amount a game day as what it is in a real hour (or minute, or second): whole from ten on, with a decimal below. */
export function rate(perDay: number): number {
  const v = (perDay * per().ms) / dayMs;
  return Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
}

/** "45 s", "35 min", "1 h 40 min", and from ten hours whole hours: "16 h" */
export function realText(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000 - 1e-6));
  if (s < 60) return `${s} s`;
  const min = Math.ceil(s / 60);
  if (min < 60) return `${min} min`;
  if (min >= 600) return `${Math.round(min / 60)} h`;
  return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
}

/** what `hours` game hours are in real time */
export const inTime = (hours: number): string => realText((hours * dayMs) / 24);
