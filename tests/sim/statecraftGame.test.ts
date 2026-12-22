import { applyOrder, dailyUpdate, step, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { REFORM_INFLUENCE, START_STATECRAFT } from '../../src/sim/statecraft';
import { place, tiny } from './helpers';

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

test('a reform needs influence, costs it and some stability, and must wait before the next', () => {
  const g = tiny();
  const r0 = applyOrder(g, { type: 'reform', nation: 0, government: 'republic' });
  expect(!r0.ok && r0.reason).toMatch(/influence/i);
  g.nations[0].statecraft.influence = REFORM_INFLUENCE + 50;
  const stability = g.nations[0].statecraft.stability;
  expect(applyOrder(g, { type: 'reform', nation: 0, government: 'republic' })).toEqual({ ok: true });
  expect(g.nations[0].statecraft).toMatchObject({ government: 'republic', influence: 50, lastReformDay: 0 });
  expect(g.nations[0].statecraft.stability).toBeLessThan(stability);
  g.nations[0].statecraft.influence = 500;
  const r1 = applyOrder(g, { type: 'reform', nation: 0, government: 'merchant' });
  expect(!r1.ok && r1.reason).toMatch(/day/i);
  const r2 = applyOrder(g, { type: 'reform', nation: 0, government: 'nonsense' as never });
  expect(!r2.ok && r2.reason).toMatch(/unknown/i);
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
  applyOrder(b, { type: 'setPolicy', nation: 0, ...policy });
  dailyUpdate(b);
  expect(b.nations[0].stock.money - money0).toBeGreaterThan(16);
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
