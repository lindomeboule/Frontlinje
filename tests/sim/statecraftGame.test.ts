import { applyOrder, dailyUpdate, viewFor } from '../../src/sim';
import { MORALE_CAP } from '../../src/sim/balance';
import { START_STATECRAFT } from '../../src/sim/statecraft';
import { tiny } from './helpers';

const policy = { tax: 30 };

test('a nation sets its own tax', () => {
  const g = tiny();
  expect(applyOrder(g, { type: 'setPolicy', nation: 0, ...policy })).toEqual({ ok: true });
  expect(g.nations[0].statecraft).toMatchObject(policy);
  expect(g.nations[1].statecraft.tax).toBe(START_STATECRAFT.tax);
});

test.each([
  ['tax not a number', { ...policy, tax: NaN }, /tax/i],
  ['tax too high', { ...policy, tax: 61 }, /tax/i],
  ['no tax', {}, /tax/i],
])('a bad policy is refused and changes nothing: %s', (_name, bad, reason) => {
  const g = tiny();
  const before = JSON.stringify(g);
  const r = applyOrder(g, { type: 'setPolicy', nation: 0, ...(bad as typeof policy) });
  expect(r.ok).toBe(false);
  expect(!r.ok && r.reason).toMatch(reason);
  expect(JSON.stringify(g)).toBe(before);
});

test('at the start settings a day brings the same money as before; a higher tax brings more', () => {
  const a = tiny();
  a.relations = ['peace'];
  const money0 = a.nations[0].stock.money;
  dailyUpdate(a);
  // two provinces at morale 80 yield 8 money each, and five infantry are paid 1 each
  expect(a.nations[0].stock.money - money0).toBe(11);
  const b = tiny();
  b.relations = ['peace'];
  applyOrder(b, { type: 'setPolicy', nation: 0, ...policy });
  dailyUpdate(b);
  expect(b.nations[0].stock.money - money0).toBeGreaterThan(11);
});

const days = (g: ReturnType<typeof tiny>, n: number) => {
  let uprisings = 0;
  for (let d = 0; d < n; d++) {
    for (const nation of g.nations) nation.stock = { food: 500, wood: 500, iron: 500, coal: 500, oil: 500, money: 500 };
    g.events = [];
    dailyUpdate(g);
    uprisings += g.events.filter((e) => e.type === 'uprising' && e.nation === 0).length;
  }
  return uprisings;
};
const peaceful = () => {
  const g = tiny();
  g.relations = ['peace'];
  g.armies = [];
  return g;
};

test('a tax above the free rate brings morale down a step a day to its limit, and a lower one lets it rise again', () => {
  const g = peaceful();
  g.nations[0].statecraft.tax = 30;
  days(g, 1);
  expect(g.provinces[0].morale).toBe(75);
  days(g, 10);
  expect(g.provinces[0].morale).toBe(MORALE_CAP - 15);
  expect(g.provinces[3].morale).toBe(MORALE_CAP); // the other nation is untouched
  g.nations[0].statecraft.tax = 20;
  days(g, 10);
  expect(g.provinces[0].morale).toBe(MORALE_CAP);
});

test('a war lowers the highest morale a little in both countries', () => {
  const g = peaceful();
  g.relations = ['war'];
  days(g, 5);
  expect([g.provinces[0].morale, g.provinces[3].morale]).toEqual([MORALE_CAP - 3, MORALE_CAP - 3]);
});

test('the highest tax in a war brings uprisings; the free rate never does', () => {
  const g = peaceful(), calm = peaceful();
  g.relations = calm.relations = ['war'];
  g.nations[0].statecraft.tax = 60;
  expect(days(g, 100)).toBeGreaterThan(0);
  expect(days(calm, 100)).toBe(0);
});

test('a nation sees its own statecraft and what it would bring; of others nothing', () => {
  const g = tiny();
  const v = viewFor(g, 0);
  expect(v.statecraft).toEqual(g.nations[0].statecraft);
  expect(v.projection?.net).toBe(16);
  expect(v.nations[1]).not.toHaveProperty('statecraft');
  expect(v.statecraft).not.toBe(g.nations[0].statecraft);
});
