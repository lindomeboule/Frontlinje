import { MSG } from '../../src/sim/messages';

test('ally limits read right for one and for many', () => {
  expect(MSG.allyCap(1)).toBe('You may have at most 1 ally.');
  expect(MSG.allyCap(3)).toBe('You may have at most 3 allies.');
  expect(MSG.allyCapOther(1)).toBe('One of you already has 1 ally.');
  expect(MSG.allyCapOther(3)).toBe('One of you already has 3 allies.');
});

test('no refusal is left in Swedish', () => {
  const all = Object.values(MSG).flatMap((m) => (typeof m === 'string' ? [m] : [(m as (...a: number[]) => string)(1, 2)]));
  for (const text of all) expect(text).not.toMatch(/[åäö]/i);
});
