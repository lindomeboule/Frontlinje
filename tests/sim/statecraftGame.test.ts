import { applyOrder, dailyUpdate, step, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { REFORM_INFLUENCE, START_STATECRAFT } from '../../src/sim/statecraft';
import { place, tiny } from './helpers';

const policy = { tax: 30, spending: 120, budget: { military: 40, administration: 20, infrastructure: 20, welfare: 20 } };

test('a nation sets its own tax, spending and budget', () => {
  const g = tiny();
  expect(applyOrder(g, { type: 'setPolicy', nation: 0, ...policy })).toEqual({ ok: true });
  expect(g.nations[0].statecraft).toMatchObject(policy);
  expect(g.nations[1].statecraft.tax).toBe(START_STATECRAFT.tax);
});

test.each([
  ['tax not a number', { ...policy, tax: NaN }, /skatt/i],
  ['tax too high', { ...policy, tax: 61 }, /skatt/i],
  ['spending too low', { ...policy, spending: 10 }, /utgift/i],
  ['budget not 100', { ...policy, budget: { military: 50, administration: 20, infrastructure: 20, welfare: 20 } }, /budget/i],
  ['budget missing', { tax: 20, spending: 100 }, /budget/i],
])('a bad policy is refused and changes nothing: %s', (_name, bad, reason) => {
  const g = tiny();
  const before = JSON.stringify(g);
  const r = applyOrder(g, { type: 'setPolicy', nation: 0, ...(bad as typeof policy) });
  expect(r.ok).toBe(false);
  expect(!r.ok && r.reason).toMatch(reason);
  expect(JSON.stringify(g)).toBe(before);
});

test('a reform needs influence, costs it and some stability, and must wait before the next', () => {
  const g = tiny();
  const r0 = applyOrder(g, { type: 'reform', nation: 0, government: 'republic' });
  expect(!r0.ok && r0.reason).toMatch(/inflytande/i);
  g.nations[0].statecraft.influence = REFORM_INFLUENCE + 50;
  const stability = g.nations[0].statecraft.stability;
  expect(applyOrder(g, { type: 'reform', nation: 0, government: 'republic' })).toEqual({ ok: true });
  expect(g.nations[0].statecraft).toMatchObject({ government: 'republic', influence: 50, lastReformDay: 0 });
  expect(g.nations[0].statecraft.stability).toBeLessThan(stability);
  g.nations[0].statecraft.influence = 500;
  const r1 = applyOrder(g, { type: 'reform', nation: 0, government: 'merchant' });
  expect(!r1.ok && r1.reason).toMatch(/dag/i);
  const r2 = applyOrder(g, { type: 'reform', nation: 0, government: 'nonsense' as never });
  expect(!r2.ok && r2.reason).toMatch(/okänt/i);
});

test('at the start settings a day brings the same money as before; a higher tax brings more', () => {
  const a = tiny();
  a.relations = ['peace'];
  const money0 = a.nations[0].stock.money;
  dailyUpdate(a);
  // two provinces at morale 80 yield 8 money each in stage 2
  expect(a.nations[0].stock.money - money0).toBe(16);
  const b = tiny();
  b.relations = ['peace'];
  applyOrder(b, { type: 'setPolicy', nation: 0, ...policy, spending: 100 });
  dailyUpdate(b);
  expect(b.nations[0].stock.money - money0).toBeGreaterThan(16);
});

test('infrastructure spending makes the provinces produce more', () => {
  const a = tiny(), b = tiny();
  a.relations = b.relations = ['peace'];
  applyOrder(b, { type: 'setPolicy', nation: 0, tax: 20, spending: 150, budget: { military: 0, administration: 0, infrastructure: 100, welfare: 0 } });
  dailyUpdate(a);
  dailyUpdate(b);
  expect(b.nations[0].stock.food).toBeGreaterThan(a.nations[0].stock.food);
});

test('military spending makes armies hit harder', () => {
  const fight = (military: boolean) => {
    const g = tiny();
    if (military)
      applyOrder(g, { type: 'setPolicy', nation: 0, tax: 20, spending: 150, budget: { military: 100, administration: 0, infrastructure: 0, welfare: 0 } });
    place(g, 0, 2); // nation 0 attacks nation 1 in its own province
    place(g, 1, 2);
    for (let i = 0; i < 6 * 4; i++) step(g);
    return g.armies.find((a) => a.owner === 1)?.hp.infantry ?? 0;
  };
  expect(fight(true)).toBeLessThan(fight(false));
});

test('statecraft moves once a day; a war raises discontent', () => {
  const g = tiny(); // nations 0 and 1 are at war
  g.armies = [];
  const start = g.nations[0].statecraft.discontent;
  for (let i = 0; i < STEPS_PER_DAY * 10; i++) step(g);
  expect(g.nations[0].statecraft.discontent).toBeGreaterThan(start);
  expect(g.nations[0].statecraft.influence).toBeGreaterThan(START_STATECRAFT.influence);
});

test('very high discontent brings uprisings', () => {
  const g = tiny();
  g.relations = ['peace'];
  g.armies = [];
  g.nations[0].statecraft.discontent = 100;
  g.nations[0].statecraft.tax = 60;
  let uprisings = 0;
  for (let d = 0; d < 60; d++) {
    dailyUpdate(g);
    uprisings += g.events.filter((e) => e.type === 'uprising' && e.tick === g.tick).length;
    g.tick += STEPS_PER_DAY;
  }
  expect(uprisings).toBeGreaterThan(0);
});

test('a nation sees its own statecraft and what it would bring; of others only the public part', () => {
  const g = tiny();
  const v = viewFor(g, 0);
  expect(v.statecraft).toEqual(g.nations[0].statecraft);
  expect(v.projection?.net).toBe(16);
  expect(v.nations[1]).toMatchObject({ government: 'monarchy', stability: START_STATECRAFT.stability, discontent: START_STATECRAFT.discontent });
  expect(v.statecraft).not.toBe(g.nations[0].statecraft);
});
