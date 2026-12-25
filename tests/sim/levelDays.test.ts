import { deserialize, serialize } from '../../src/app/save';
import { decideOrders } from '../../src/ai/simpleAi';
import { applyOrder, opensOn, SOLO_RULES, STEPS_PER_DAY, viewFor, type GameState } from '../../src/sim';
import { makeNewspaper } from '../../src/match/newspaper';
import { tiny } from './helpers';

/** the morning of a day, with a barracks at a level and money enough */
const on = (day: number, level: number, rules = SOLO_RULES): GameState => {
  const g = tiny();
  g.rules = rules;
  g.tick = (day - 1) * STEPS_PER_DAY;
  g.provinces[0].buildings = ['barracks'];
  if (level > 1) g.provinces[0].levels = { barracks: level };
  return g;
};
const raise = (g: GameState) => applyOrder(g, { type: 'build', nation: 0, province: 0, building: 'barracks' });

test('level 2 opens on day 5, 3 on day 12 and 4 on day 22, to the minute', () => {
  for (const [level, day] of [[2, 5], [3, 12], [4, 22]]) {
    const g = on(day, level - 1);
    g.tick--;
    const money = g.nations[0].stock.money;
    expect(raise(g)).toEqual({ ok: false, reason: `Level ${level} opens on day ${day}.` });
    expect(g.nations[0].stock.money).toBe(money);
    g.tick++;
    expect(raise(g).ok).toBe(true);
  }
});

test('new buildings can be built from the start, and nobody can queue a level that is not open', () => {
  const g = on(1, 1);
  expect(applyOrder(g, { type: 'build', nation: 0, province: 0, building: 'works' }).ok).toBe(true);
  expect(applyOrder(g, { type: 'build', nation: 0, province: 0, building: 'works' }).ok).toBe(false);
});

test('a game from before keeps its rules, and a save keeps the days', () => {
  const { levelDays: _, ...old } = SOLO_RULES;
  expect(raise(on(1, 1, old)).ok).toBe(true);
  expect(deserialize(serialize(on(1, 1))).rules.levelDays).toEqual([5, 12, 22]);
  expect(() => deserialize(serialize(on(1, 1, { ...SOLO_RULES, levelDays: [5, 3, 1] })))).toThrow();
});

test('the computer waits too, and the paper tells when a level opens', () => {
  const g = on(1, 1);
  Object.assign(g.nations[1].stock, { money: 90000, wood: 90000, iron: 90000, coal: 90000, food: 90000 });
  g.provinces[3].buildings = ['barracks', 'factory', 'fortress', 'works'];
  for (const o of decideOrders(viewFor(g, 1))) if (o.type === 'build') expect(applyOrder(g, o)).toEqual({ ok: true });
  expect(makeNewspaper(on(5, 1), [], []).news).toContain('Buildings can now be raised to level 2');
  expect(makeNewspaper(on(6, 1), [], []).news.join()).not.toContain('raised');
  expect(opensOn(on(5, 1), 3)).toBe(12);
});
