import { joinNames, makeNames, theNation } from '../../src/sim/names';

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

describe('theNation and joinNames', () => {
  test('titled names take "the", plain ones do not', () => {
    expect(theNation('Kingdom of North Sweden')).toBe('the Kingdom of North Sweden')
    expect(theNation('Republic of East USA', true)).toBe('The Republic of East USA')
    expect(theNation('Grand Duchy of Westwick')).toBe('the Grand Duchy of Westwick')
    expect(theNation('United Kingdom')).toBe('the United Kingdom')
    expect(theNation('Netherlands', true)).toBe('The Netherlands')
    expect(theNation('Sweden')).toBe('Sweden')
    expect(theNation('Poland')).toBe('Poland')
    expect(theNation('Poland', true)).toBe('Poland')
  })
  test('lists join with commas and "and"', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(['A'])).toBe('A')
    expect(joinNames(['A', 'B'])).toBe('A and B')
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C')
  })
  test('an Oxford comma when a name itself holds "and"', () => {
    expect(joinNames(['Serbia', 'Bosnia and Herzegovina', 'Croatia'])).toBe('Serbia, Bosnia and Herzegovina, and Croatia')
    expect(joinNames(['Bosnia and Herzegovina', 'Croatia'])).toBe('Bosnia and Herzegovina and Croatia')
  })
  test('Western Sahara takes "the"', () => {
    expect(theNation('Western Sahara')).toBe('the Western Sahara')
  })
})
