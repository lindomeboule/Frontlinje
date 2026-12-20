import { nextU32, randInt } from '../../src/sim/rng';

test('same seed gives same sequence', () => {
  const a = { rng: 42 }, b = { rng: 42 };
  expect([nextU32(a), nextU32(a), nextU32(a)]).toEqual([nextU32(b), nextU32(b), nextU32(b)]);
});

test('randInt stays in range and hits both ends', () => {
  const s = { rng: 1 };
  const seen = new Set<number>();
  for (let i = 0; i < 500; i++) {
    const v = randInt(s, 3, 6);
    expect(v).toBeGreaterThanOrEqual(3);
    expect(v).toBeLessThanOrEqual(6);
    seen.add(v);
  }
  expect(seen.size).toBe(4);
});

test('state is a uint32 after each call', () => {
  const s = { rng: 7 };
  nextU32(s);
  expect(Number.isInteger(s.rng) && s.rng >= 0 && s.rng < 2 ** 32).toBe(true);
});
