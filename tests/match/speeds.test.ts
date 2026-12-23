import { AWAY_MS, awayAfter } from '../../server/match';
import { dayLength, matchDays, PACE_NAMES, PACES, paceLabel, paceStepMs, readSettings, speedOf } from '../../src/match/settings';
import { STEPS_PER_DAY } from '../../src/sim';

const HOUR = 3600 * 1000;

test('five speeds, each as many times quicker as it says', () => {
  expect(PACE_NAMES.map(paceLabel)).toEqual(['1×', '2×', '4×', '6×', '8×']);
  for (const p of PACE_NAMES) expect(PACES[p] * parseInt(p)).toBeCloseTo(16 * HOUR);
  expect(PACE_NAMES.map((p) => dayLength(PACES[p]).replace(/\u00a0/g, ' '))).toEqual(['16 h', '8 h', '4 h', '2 h 40 min', '2 h']);
  expect(PACE_NAMES.map((p) => matchDays(PACES[p]))).toEqual([53, 27, 13, 9, 7]);
});

test('a request names a speed, and only one of these', () => {
  for (const p of PACE_NAMES) {
    const r = readSettings({ pace: p });
    expect(r.ok && r.settings.stepMs).toBe(paceStepMs(p));
    expect(Number.isInteger(paceStepMs(p)), p).toBe(true); // the database keeps whole ms
  }
  for (const pace of ['3x', '16x', 'fast', '4×', 4, null, '__proto__']) expect(readSettings({ pace }).ok, String(pace)).toBe(false);
});

test('a running game is known by its speed; one from before keeps the day it had', () => {
  for (const p of PACE_NAMES) expect(speedOf(paceStepMs(p) * STEPS_PER_DAY)).toBe(paceLabel(p));
  expect(speedOf(HOUR)).toBeNull();
  expect(speedOf(3 * HOUR)).toBeNull();
});

test('the computer steps in after a day and a night, sooner in a quick game', () => {
  expect(PACE_NAMES.map((p) => Math.round(awayAfter(paceStepMs(p)) / HOUR))).toEqual([24, 24, 24, 16, 12]);
  expect(awayAfter(null)).toBe(AWAY_MS);
  expect(awayAfter((8 * HOUR) / STEPS_PER_DAY)).toBe(AWAY_MS);
});
