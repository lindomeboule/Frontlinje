import { MORALE_CAP } from '../../src/sim/balance';
import { START_STATECRAFT, TAX_FREE, TAX_MAX, checkPolicy, project } from '../../src/sim/statecraft';

const calm = { baseMoney: 100, wars: 0 };

test('at the start settings the treasury gets what the provinces yield and morale is untouched', () => {
  expect(project(START_STATECRAFT, calm)).toEqual({ net: 100, taxMorale: 0, warMorale: 0, moraleLimit: MORALE_CAP });
});

test('a tax up to the free rate costs nothing; above it every step brings money and takes morale', () => {
  for (let tax = 0; tax <= TAX_FREE; tax++) expect(project({ tax }, calm).moraleLimit).toBe(MORALE_CAP);
  for (let tax = TAX_FREE + 1; tax <= TAX_MAX; tax++) {
    const a = project({ tax: tax - 1 }, calm), b = project({ tax }, calm);
    expect(b.net).toBeGreaterThan(a.net);
    expect(b.moraleLimit).toBeLessThan(a.moraleLimit);
  }
  expect(project({ tax: 30 }, calm).moraleLimit).toBe(65);
});

test('every war lowers the highest morale a little, together never by more than 15', () => {
  expect(project(START_STATECRAFT, { ...calm, wars: 1 }).moraleLimit).toBe(77);
  expect(project(START_STATECRAFT, { ...calm, wars: 40 }).moraleLimit).toBe(65);
});

test('every projected number is a whole number and morale never goes below 0', () => {
  for (const tax of [0, 7, 33, 60]) {
    const p = project({ tax }, { baseMoney: 37, wars: 50 });
    for (const v of Object.values(p)) expect(Number.isInteger(v)).toBe(true);
    expect(p.moraleLimit).toBeGreaterThanOrEqual(0);
  }
});

test('the highest tax pays less in the long run than a middling one: money follows morale', () => {
  const settled = (tax: number) => project({ tax }, calm).net * project({ tax }, calm).moraleLimit;
  expect(settled(TAX_MAX)).toBeLessThan(settled(35));
  expect(settled(35)).toBeGreaterThan(settled(TAX_FREE));
});

test('policies outside the allowed range are refused with a reason', () => {
  expect(checkPolicy({ tax: 20 })).toBeNull();
  for (const tax of [61, -1, 20.5, NaN, undefined as never]) expect(checkPolicy({ tax })).toMatch(/tax/i);
});
