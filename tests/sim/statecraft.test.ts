import {
  GOVERNMENTS, REFORM_COOLDOWN_DAYS, REFORM_INFLUENCE, START_STATECRAFT,
  checkPolicy, checkReform, dailyStatecraft, project, setBudgetShare, type Statecraft,
} from '../../src/sim/statecraft';

const fresh = (over: Partial<Statecraft> = {}): Statecraft => ({ ...START_STATECRAFT, budget: { ...START_STATECRAFT.budget }, ...over });
const calm = { baseMoney: 100, wars: 0, starving: false };

test('a nation starts with a 20 % tax, full spending and an even budget', () => {
  expect(START_STATECRAFT.tax).toBe(20);
  expect(START_STATECRAFT.spending).toBe(100);
  expect(Object.values(START_STATECRAFT.budget).reduce((a, b) => a + b, 0)).toBe(100);
});

test('at the start settings the treasury gets what the provinces yield, as before', () => {
  expect(project(fresh(), calm).net).toBe(100);
});

test('a higher tax brings more money but more discontent', () => {
  const low = project(fresh({ tax: 10 }), calm), high = project(fresh({ tax: 40 }), calm);
  expect(high.net).toBeGreaterThan(low.net);
  expect(high.discontentTarget).toBeGreaterThan(low.discontentTarget);
});

test('spending more costs money; welfare lowers discontent, administration raises stability and efficiency', () => {
  expect(project(fresh({ spending: 150 }), calm).net).toBeLessThan(project(fresh(), calm).net);
  const welfare = fresh({ budget: { military: 15, administration: 20, infrastructure: 15, welfare: 50 } });
  expect(project(welfare, calm).discontentTarget).toBeLessThan(project(fresh(), calm).discontentTarget);
  const admin = fresh({ budget: { military: 15, administration: 55, infrastructure: 15, welfare: 15 } });
  expect(project(admin, calm).stabilityTarget).toBeGreaterThan(project(fresh(), calm).stabilityTarget);
  expect(project(admin, calm).income).toBeGreaterThan(project(fresh(), calm).income);
});

test('infrastructure lifts production and military spending lifts the armies, by at most a third', () => {
  const infra = project(fresh({ budget: { military: 10, administration: 10, infrastructure: 70, welfare: 10 } }), calm);
  expect(infra.production).toBeGreaterThan(100);
  expect(infra.production).toBeLessThanOrEqual(133);
  const army = project(fresh({ spending: 150, budget: { military: 85, administration: 5, infrastructure: 5, welfare: 5 } }), calm);
  expect(army.combat).toBeGreaterThan(100);
  expect(army.combat).toBeLessThanOrEqual(133);
  expect(project(fresh(), calm).production).toBe(100);
  expect(project(fresh(), calm).combat).toBe(100);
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
    seen.add(JSON.stringify([p.income, p.discontentTarget, p.stabilityTarget, p.influence, p.combat]));
  }
  expect(seen.size).toBe(Object.keys(GOVERNMENTS).length);
});

test('every projected number is a whole number and the targets stay within 0–100', () => {
  for (const tax of [0, 7, 33, 60])
    for (const spending of [50, 99, 150]) {
      const p = project(fresh({ tax, spending, discontent: 100, stability: 0 }), { baseMoney: 37, wars: 5, starving: true });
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

test('moving one budget slider rescales the others so the budget still sums to 100', () => {
  const b = setBudgetShare(START_STATECRAFT.budget, 'welfare', 70);
  expect(b.welfare).toBe(70);
  expect(Object.values(b).reduce((a, c) => a + c, 0)).toBe(100);
  expect(Object.values(b).every((v) => Number.isInteger(v) && v >= 0)).toBe(true);
  const all = setBudgetShare(START_STATECRAFT.budget, 'military', 100);
  expect(all).toEqual({ military: 100, administration: 0, infrastructure: 0, welfare: 0 });
  const back = setBudgetShare(all, 'military', 40);
  expect(back.military).toBe(40);
  expect(Object.values(back).reduce((a, c) => a + c, 0)).toBe(100);
  expect(setBudgetShare(START_STATECRAFT.budget, 'welfare', 130).welfare).toBe(100);
});

test('policies outside the allowed range are refused with a reason', () => {
  expect(checkPolicy({ tax: 20, spending: 100, budget: START_STATECRAFT.budget })).toBeNull();
  expect(checkPolicy({ tax: 61, spending: 100, budget: START_STATECRAFT.budget })).toMatch(/tax/i);
  expect(checkPolicy({ tax: 20.5, spending: 100, budget: START_STATECRAFT.budget })).toMatch(/tax/i);
  expect(checkPolicy({ tax: 20, spending: 151, budget: START_STATECRAFT.budget })).toMatch(/spending/i);
  expect(checkPolicy({ tax: 20, spending: 100, budget: { military: 50, administration: 50, infrastructure: 10, welfare: 0 } })).toMatch(/budget/i);
  expect(checkPolicy({ tax: 20, spending: 100, budget: { military: -10, administration: 60, infrastructure: 25, welfare: 25 } })).toMatch(/budget/i);
  expect(checkPolicy({ tax: 20, spending: 100, budget: { military: 25, administration: 25, infrastructure: 25 } as never })).toMatch(/budget/i);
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
