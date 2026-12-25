import { expect, test } from 'vitest';
import { createWorldGame, dailyUpdate, SOLO_RULES, step, STEPS_PER_DAY, STOCK_KEYS, viewFor, type GameState } from '../../src/sim';
import { trickle } from '../../src/sim/economy';
import { WORLD } from '../../src/world/world';

const copy = (g: GameState): GameState => JSON.parse(JSON.stringify(g));
const game = (): GameState => createWorldGame(WORLD, { seed: 5, human: 0, rules: SOLO_RULES });
/** a day of nothing but income */
const day = (g: GameState, during: (g: GameState, at: number) => void = () => undefined): GameState => {
  for (let i = 1; i < STEPS_PER_DAY; i++) {
    g.tick++;
    trickle(g);
    during(g, i);
  }
  g.tick++;
  dailyUpdate(g);
  return g;
};
const atOnce = (g: GameState): GameState => ((g.tick += STEPS_PER_DAY), dailyUpdate(g), g);

test('what a day gives comes in little by little, and is the same in all', () => {
  const g = game(), whole = copy(g);
  for (let d = 0; d < 4; d++) {
    const start = { ...g.nations[0].stock }, income = viewFor(g, 0).income.money, seen: number[] = [];
    day(g, () => seen.push(g.nations[0].stock.money));
    atOnce(whole);
    expect(g.nations.map((n) => n.stock)).toEqual(whole.nations.map((n) => n.stock));
    expect(g.provinces.map((p) => p.morale)).toEqual(whole.provinces.map((p) => p.morale));
    expect(g.nations.every((n) => n.today === undefined)).toBe(true);
    // half a day, half of it, and never a jump
    expect(Math.abs(seen[71] - start.money - income / 2)).toBeLessThanOrEqual(1);
    seen.reduce((a, b) => (expect(b - a).toBeLessThanOrEqual(Math.ceil(income / STEPS_PER_DAY)), b));
  }
});

test('who spends it as it comes lacks nothing at the end of the day', () => {
  const g = game(), n = g.nations[0], before = g.events.length;
  let spent = 0;
  day(g, () => STOCK_KEYS.forEach((k) => ((spent += n.stock[k]), (n.stock[k] = 0))));
  expect(spent).toBeGreaterThan(300);
  expect(STOCK_KEYS.every((k) => n.stock[k] >= 0)).toBe(true);
  expect(g.events.slice(before).filter((e) => 'nation' in e && e.nation === 0 && ['starving', 'shortage', 'unpaid'].includes(e.type))).toEqual([]);
});

test('land that is lost during the day takes nothing below zero', () => {
  const g = game(), n = g.nations[0];
  day(g, (s, at) => {
    STOCK_KEYS.forEach((k) => (n.stock[k] = 0));
    if (at === 100) for (const p of s.provinces) if (p.owner === 0 && p.id !== n.capital) p.owner = 1;
  });
  expect(STOCK_KEYS.every((k) => Number.isInteger(n.stock[k]) && n.stock[k] >= 0)).toBe(true);
});

test('a game from before this was so gets its share of the day under way at once', () => {
  const g = game();
  g.tick = 71;
  const start = g.nations[0].stock.money, income = viewFor(g, 0).income.money;
  step(g);
  expect(Math.abs(g.nations[0].stock.money - start - income / 2)).toBeLessThanOrEqual(1);
});
