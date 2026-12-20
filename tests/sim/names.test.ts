import { makeNames } from '../../src/sim/names';

test('makeNames gives 875 unique readable English names', () => {
  const names = makeNames({ rng: 7 }, 875);
  expect(names.length).toBe(875);
  expect(new Set(names).size).toBe(875);
  for (const n of names) {
    expect(n).not.toMatch(/[åäöÅÄÖ]/);
    expect(n).toMatch(/^[A-Z][a-z]+$/);
  }
});

test('makeNames is the same for the same seed', () => {
  expect(makeNames({ rng: 3 }, 20)).toEqual(makeNames({ rng: 3 }, 20));
});

test('no generated name is a real country', () => {
  const en = new Intl.DisplayNames(['en'], { type: 'region' });
  const countries = new Set<string>();
  for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const name = en.of(a + b);
    if (name && name !== a + b) countries.add(name.toLowerCase());
  }
  expect(countries.size).toBeGreaterThan(200);
  const all = makeNames({ rng: 1 }, 1100);
  for (const n of all) expect(countries.has(n.toLowerCase())).toBe(false);
});
