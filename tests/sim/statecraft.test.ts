import { applyOrder, dailyUpdate, viewFor, type Order } from '../../src/sim';
import { MORALE_CAP } from '../../src/sim/balance';
import { project } from '../../src/sim/statecraft';
import { tiny } from './helpers';

test('the treasury gets what the provinces yield, and in peace morale is untouched', () => {
  expect(project({ baseMoney: 1000, wars: 0 })).toEqual({ net: 1000, warMorale: 0, moraleLimit: MORALE_CAP });
});

test('every war lowers the highest morale a little, together never by more than 15', () => {
  expect(project({ baseMoney: 1000, wars: 1 }).moraleLimit).toBe(77);
  expect(project({ baseMoney: 1000, wars: 40 }).moraleLimit).toBe(65);
});

test('there is no tax to set', () => {
  const g = tiny(), before = JSON.stringify(g);
  expect(applyOrder(g, { type: 'setPolicy', nation: 0, tax: 30 } as unknown as Order).ok).toBe(false);
  expect(JSON.stringify(g)).toBe(before);
});

test('a day brings the money of the provinces, less the pay', () => {
  const g = tiny();
  g.relations = ['peace'];
  const before = g.nations[0].stock.money;
  dailyUpdate(g);
  // two provinces at morale 80 yield about 80 money each, and five infantry are paid 1 each
  expect(g.nations[0].stock.money - before).toBe(109);
});

test('a war lowers the highest morale in both countries, and brings no uprisings by itself', () => {
  const g = tiny();
  g.armies = [];
  let uprisings = 0;
  for (let d = 0; d < 100; d++) {
    for (const n of g.nations) n.stock = { food: 5000, wood: 5000, iron: 5000, coal: 5000, oil: 5000, money: 5000 };
    g.events = [];
    dailyUpdate(g);
    uprisings += g.events.filter((e) => e.type === 'uprising').length;
  }
  expect([g.provinces[0].morale, g.provinces[3].morale]).toEqual([MORALE_CAP - 3, MORALE_CAP - 3]);
  expect(uprisings).toBe(0);
});

test('a nation sees what its day brings; of others nothing', () => {
  const v = viewFor(tiny(), 0);
  expect(v.projection?.net).toBe(159);
  expect(v.nations[1]).not.toHaveProperty('projection');
});
