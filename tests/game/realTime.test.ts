import { SPEED_M_PER_STEP, STEPS_PER_DAY } from '../../src/sim/balance';
import { worldOf } from '../../src/world/scenarios';
import { afterEach, expect, test } from 'vitest';
import { ACTION_TIP } from '../../src/game/map/armyActions';
import { inTime, realText, setDayLength } from '../../src/game/realTime';

const HOUR = 3_600_000;
afterEach(() => setDayLength(4 * HOUR));

test('a game day of four real hours: 24 game hours are 4 h, 98 are 16 h', () => {
  expect(inTime(24)).toBe('4 h');
  expect(inTime(98)).toBe('16 h');
  expect(inTime(10)).toBe('1 h 40 min');
  expect(inTime(5)).toBe('50 min');
});

test('the same march at another pace', () => {
  setDayLength(16 * HOUR);
  expect(inTime(12)).toBe('8 h');
  setDayLength(24_000);
  expect(inTime(12)).toBe('12 s');
  setDayLength(0); // no such pace: the usual one
  expect(inTime(24)).toBe('4 h');
});

test('texts with a time in them follow the pace too', () => {
  expect(ACTION_TIP.entrench).toContain('Takes 2 h.');
  setDayLength(8 * HOUR);
  expect(ACTION_TIP.entrench).toContain('Takes 4 h.');
});

test('it never says nothing is left, and rounds up', () => {
  expect(realText(0)).toBe('1 s');
  expect(realText(59_500)).toBe('1 min');
  expect(realText(61_000)).toBe('2 min');
  expect(realText(HOUR - 1000)).toBe('1 h');
});

test('in the usual pace infantry goes from the north of Sweden to Gotaland in about two and a half hours', () => {
  const w = worldOf('world'), at = (n: string) => w.provinces.findIndex((p) => p.name === n);
  const way = ['Norrbotten', 'Vasterbotten', 'Angermanland', 'Halsingland', 'Dalarna', 'Svealand', 'Gotaland'].map(at);
  const km = way.slice(1).reduce((sum, to, i) => sum + w.provinces[way[i]].links.find((l) => l.to === to)!.km, 0);
  const hours = ((km * 1000) / SPEED_M_PER_STEP.infantry / STEPS_PER_DAY) * 4;
  expect(hours).toBeGreaterThan(2.2);
  expect(hours).toBeLessThan(2.8);
});
