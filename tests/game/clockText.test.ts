import { clockText } from '../../src/game/clockText';
import { STEPS_PER_DAY } from '../../src/sim';

const STEP = 75_000;
const MIN = 60_000;
const NOW = 1_000_000_000;

/** a clock at day (counted from 1), hour and minute, with the next step due in `nextIn` ms */
function clock(day: number, hh: number, mm: number, nextIn = STEP, lastDay = 80) {
  const tick = (day - 1) * STEPS_PER_DAY + hh * 6 + mm / 10;
  return { tick, nextStepAt: NOW + nextIn, stepMs: STEP, lastDay };
}

test('day and time of day, the countdown to the next day and the last day', () => {
  // 14:30 -> 57 steps left in the day: the next one in 75 s, then 56 more = 71 min 15 s -> 1 h 12 min
  expect(clockText(clock(12, 14, 30), NOW)).toBe('Dag 12, 14:30 · ny dag om 1 h 12 min · slut dag 80');
});

test('the first moment of the match', () => {
  // 144 steps of 75 s = 3 h
  expect(clockText(clock(1, 0, 0), NOW)).toBe('Dag 1, 00:00 · ny dag om 3 h · slut dag 80');
});

test('the countdown runs with real time towards the next step', () => {
  // the last step of the day, due in 30 s
  expect(clockText(clock(5, 23, 50, 30_000), NOW)).toBe('Dag 5, 23:50 · ny dag om 1 min · slut dag 80');
  // 21:00 -> 18 steps; the next one already late counts as now: 17 x 75 s = 21 min 15 s, rounded up
  expect(clockText(clock(5, 21, 0, -5_000), NOW)).toBe('Dag 5, 21:00 · ny dag om 22 min · slut dag 80');
  expect(clockText(clock(5, 21, 0), NOW + 10 * MIN)).toBe('Dag 5, 21:00 · ny dag om 22 min · slut dag 80');
});

test('on the last day the countdown is to the end', () => {
  expect(clockText(clock(80, 22, 0), NOW)).toBe('Dag 80, 22:00 · slut om 15 min');
});

test('after the last day the match is over', () => {
  expect(clockText({ tick: 80 * STEPS_PER_DAY, nextStepAt: 0, stepMs: STEP, lastDay: 80 }, NOW)).toBe('Dag 80 · matchen är slut');
});

test('a clock that stands still has no countdown', () => {
  expect(clockText({ ...clock(1, 0, 0), nextStepAt: 0 }, NOW)).toBe('Dag 1, 00:00 · klockan står still · slut dag 80');
});

test('without a last day there is no end text', () => {
  expect(clockText(clock(3, 6, 0, STEP, 0), NOW)).toBe('Dag 3, 06:00 · ny dag om 2 h 15 min');
});
