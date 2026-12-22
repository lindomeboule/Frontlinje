import {
  GOVERNMENTS, REFORM_COOLDOWN_DAYS, REFORM_INFLUENCE, START_STATECRAFT,
  checkPolicy, checkReform, dailyStatecraft, project, type Statecraft,
} from '../../src/sim/statecraft';

const fresh = (over: Partial<Statecraft> = {}): Statecraft => ({ ...START_STATECRAFT, ...over });
const calm = { baseMoney: 100, wars: 0, starving: false };

test('at the start settings the treasury gets what the provinces yield, as before', () => {
  expect(project(fresh(), calm).net).toBe(100);
});

test('a higher tax brings more money but more discontent', () => {
  const low = project(fresh({ tax: 10 }), calm), high = project(fresh({ tax: 40 }), calm);
  expect(high.net).toBeGreaterThan(low.net);
  expect(high.discontentTarget).toBeGreaterThan(low.discontentTarget);
});

test('wars and hunger make people unhappy and the state unstable', () => {
  const peace = project(fresh(), calm), war = project(fresh(), { ...calm, wars: 2, starving: true });
  expect(war.discontentTarget).toBeGreaterThan(peace.discontentTarget);
  expect(war.stabilityTarget).toBeLessThan(peace.stabilityTarget);
});

test('each government type changes the numbers and has a Swedish name', () => {
  const seen = new Set<string>();
  for (const g of Object.keys(GOVERNMENTS) as (keyof typeof GOVERNMENTS)[]) {
    expect(GOVERNMENTS[g].name.length).toBeGreaterThan(3);
    const p = project(fresh({ government: g }), calm);
    seen.add(JSON.stringify([p.net, p.discontentTarget, p.stabilityTarget, p.influence, p.combat]));
  }
  expect(seen.size).toBe(Object.keys(GOVERNMENTS).length);
});

test('every projected number is a whole number and the targets stay within 0–100', () => {
  for (const tax of [0, 7, 33, 60])
    {
      const p = project(fresh({ tax, discontent: 100, stability: 0 }), { baseMoney: 37, wars: 5, starving: true });
      for (const v of Object.values(p)) expect(Number.isInteger(v)).toBe(true);
      expect(p.discontentTarget).toBeGreaterThanOrEqual(0);
      expect(p.discontentTarget).toBeLessThanOrEqual(100);
      expect(p.stabilityTarget).toBeGreaterThanOrEqual(0);
      expect(p.stabilityTarget).toBeLessThanOrEqual(100);
    }
});

test('stability and discontent move a step a day towards their targets and influence grows', () => {
  const s = fresh({ tax: 60, discontent: 20, stability: 60, influence: 0 });
  const target = project(s, calm).discontentTarget;
  dailyStatecraft(s, calm);
  expect(s.discontent).toBeGreaterThan(20);
  expect(s.discontent).toBeLessThanOrEqual(target);
  expect(s.influence).toBeGreaterThan(0);
  for (let i = 0; i < 400; i++) dailyStatecraft(s, calm);
  expect(s.discontent).toBe(project(s, calm).discontentTarget);
  expect(s.stability).toBe(project(s, calm).stabilityTarget);
  expect(s.influence).toBeLessThanOrEqual(999);
});

test('policies outside the allowed range are refused with a reason', () => {
  expect(checkPolicy({ tax: 20 })).toBeNull();
  for (const tax of [61, -1, 20.5, NaN, undefined as never]) expect(checkPolicy({ tax })).toMatch(/tax/i);
});

test('a reform costs influence, shakes stability and must wait between reforms', () => {
  const s = fresh({ influence: REFORM_INFLUENCE, government: 'monarchy' });
  expect(checkReform(s, 'republic', 1000)).toBeNull();
  expect(checkReform(s, 'monarchy', 1000)).toMatch(/already/i);
  expect(checkReform(fresh({ influence: REFORM_INFLUENCE - 1 }), 'republic', 1000)).toMatch(/influence/i);
  expect(checkReform(fresh({ influence: 999, lastReformDay: 990 }), 'republic', 990 + REFORM_COOLDOWN_DAYS - 1)).toMatch(/day/i);
  expect(checkReform(fresh({ influence: 999, lastReformDay: 990 }), 'republic', 990 + REFORM_COOLDOWN_DAYS)).toBeNull();
  expect(checkReform(s, 'anarchy' as never, 1000)).toMatch(/unknown/i);
});
