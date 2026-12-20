import { MSG } from '../../src/sim/messages';
import { REFORM_COOLDOWN_DAYS, REFORM_INFLUENCE, START_STATECRAFT, checkReform } from '../../src/sim/statecraft';

test('ally limits read right for one and for many', () => {
  expect(MSG.allyCap(1)).toBe('You may have at most 1 ally.');
  expect(MSG.allyCap(3)).toBe('You may have at most 3 allies.');
  expect(MSG.allyCapOther(1)).toBe('One of you already has 1 ally.');
  expect(MSG.allyCapOther(3)).toBe('One of you already has 3 allies.');
});

test('the reform wait says "1 day" and "2 days"', () => {
  const sc = { ...START_STATECRAFT, budget: { ...START_STATECRAFT.budget }, influence: 999, lastReformDay: 990 };
  expect(checkReform(sc, 'republic', 990 + REFORM_COOLDOWN_DAYS - 1)).toBe('The next reform can be made in 1 day.');
  expect(checkReform(sc, 'republic', 990 + REFORM_COOLDOWN_DAYS - 2)).toBe('The next reform can be made in 2 days.');
  expect(checkReform({ ...sc, influence: 3 }, 'republic', 5000)).toBe(`Not enough influence (the reform costs ${REFORM_INFLUENCE}).`);
});

test('no refusal is left in Swedish', () => {
  const all = Object.values(MSG).flatMap((m) => (typeof m === 'string' ? [m] : [(m as (...a: number[]) => string)(1, 2)]));
  for (const text of all) expect(text).not.toMatch(/[åäö]/i);
});
