import { expect, test } from 'vitest';
import { BUILDINGS, countryMood, createWorldGame, dailyUpdate, dailyYield, developed, landItself, MOOD_USUAL, setLevel, SOLO_RULES, viewFor, type Building, type GameState } from '../../src/sim';
import { extrasOf } from '../../src/game/extras';
import { WORLD } from '../../src/world/world';
import { tiny } from './helpers';

const land = (id: number, built: [Building, number][] = [], morale = 80) => {
  const p = { id, morale, buildings: built.map(([b]) => b), levels: undefined as undefined | Partial<Record<Building, number>> };
  for (const [b, l] of built) setLevel(p, b, l);
  return p;
};

test('no two provinces are quite alike, and the numbers are not even', () => {
  const g = createWorldGame(WORLD, { seed: 4, human: 0, rules: SOLO_RULES });
  const all = g.provinces.slice(0, 200).map((p) => dailyYield(p)[1]);
  expect(new Set(all).size).toBeGreaterThan(8);
  const incomes = g.nations.slice(0, 60).map((n) => viewFor(g, n.id).income.money);
  expect(incomes.filter((v) => v % 10 !== 0).length).toBeGreaterThan(45);
  for (let i = 0; i < 2000; i++) for (const what of ['goods', 'money'] as const) expect(Math.abs(landItself(i, what))).toBeLessThanOrEqual(30);
});

test('one more level of anything beats any difference in the land, at the same morale', () => {
  let poorest = 0, richest = 0;
  for (let i = 0; i < 2000; i++) {
    if (landItself(i, 'money') < landItself(poorest, 'money')) poorest = i;
    if (landItself(i, 'money') > landItself(richest, 'money')) richest = i;
  }
  for (const morale of [20, 55, 80, 100])
    for (const b of BUILDINGS)
      for (let level = 0; level < 4; level++) {
        const less = land(richest, level ? [[b, level]] : [], morale), more = land(poorest, [[b, level + 1]], morale);
        // in whole units: where next to nothing is made they may come out the same, never the other way round
        for (const [a, b] of [[dailyYield(more)[1], dailyYield(less)[1]], [dailyYield({ ...more, id: richest })[0], dailyYield(less)[0]]]) expect(a).toBeGreaterThan(morale > 50 ? b : b - 1);
      }
  // whatever else helps them both
  expect(dailyYield(land(poorest, [['fortress', 1], ['trade', 4]]), 30, 20)[1]).toBeGreaterThan(dailyYield(land(richest, [['trade', 4]]), 30, 20)[1]);
});

test('morale counts twice: in the province itself and in the country as a whole', () => {
  const at = (...morale: number[]) => morale.map((m) => ({ owner: 0, morale: m }));
  expect(countryMood(at(80, 80, 80), 0)).toBe(MOOD_USUAL);
  expect(countryMood(at(80, 40), 0)).toBe(950);
  expect(countryMood(at(100, 100), 0)).toBe(1050);
  expect(countryMood([], 0)).toBe(MOOD_USUAL);
  const g = tiny(), before = viewFor(g, 0), here = before.provinces[0];
  g.provinces[1].morale = 20;
  const after = viewFor(g, 0);
  expect(after.mood).toBeLessThan(before.mood);
  expect(dailyYield({ ...here, morale: here.morale! }, 0, 0, undefined, after.mood)[0]).toBeLessThan(dailyYield({ ...here, morale: here.morale! }, 0, 0, undefined, before.mood)[0]);
});

test('the day brings what the player was shown', () => {
  const g: GameState = createWorldGame(WORLD, { seed: 9, human: 0, rules: SOLO_RULES });
  g.provinces.filter((p) => p.owner === 0).forEach((p, i) => (p.morale = 60 + i * 3));
  const v = viewFor(g, 0), had = { ...g.nations[0].stock };
  dailyUpdate(g);
  expect(g.nations[0].stock.money - had.money).toBe(v.income.money);
  expect(g.nations[0].stock.food - had.food).toBe(v.income.food - v.needs.food);
});

test('the player is told where it comes from', () => {
  const list = extrasOf({ ...land(3, [['fortress', 2]]), resource: 'iron' }, 0, 0, { goods: 100, money: 100 }, 965).map((x) => `${x.from} ${x.percent} ${x.of}`);
  expect(list).toContain('All that is built here 16 iron and money');
  expect(list).toContain('The mood of the country -3.5 iron and money');
  expect(developed(land(3, [['fortress', 2], ['barracks', 1]]))).toBe(24);
});
