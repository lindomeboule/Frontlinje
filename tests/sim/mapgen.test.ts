import { generateMap } from '../../src/sim/mapgen';

const gen = (seed: number, n: number) => generateMap({ rng: seed }, n);

test.each([42, 600])('%i provinces: right count, unique ids and names', (n) => {
  const m = gen(1, n);
  expect(m.provinces.length).toBe(n);
  expect(m.provinces.map((p) => p.id)).toEqual([...Array(n).keys()]);
  expect(new Set(m.provinces.map((p) => p.name)).size).toBe(n);
});

test.each([42, 600])('%i provinces: neighbor graph is symmetric and connected', (n) => {
  const m = gen(1, n);
  for (const p of m.provinces)
    for (const e of p.neighbors) {
      expect(m.provinces[e.to].neighbors.find((b) => b.to === p.id)?.km).toBe(e.km);
      expect(e.km).toBeGreaterThan(0);
    }
  const seen = new Set([0]);
  const q = [0];
  while (q.length)
    for (const e of m.provinces[q.pop()!].neighbors)
      if (!seen.has(e.to)) {
        seen.add(e.to);
        q.push(e.to);
      }
  expect(seen.size).toBe(n);
});

test('same seed gives identical map, different seed differs', () => {
  expect(JSON.stringify(gen(5, 42))).toBe(JSON.stringify(gen(5, 42)));
  expect(JSON.stringify(gen(5, 42))).not.toBe(JSON.stringify(gen(6, 42)));
});

test('all coordinates are integers inside the map', () => {
  const m = gen(3, 42);
  for (const p of m.provinces)
    for (const [x, y] of [p.center, ...p.polygon]) {
      expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
      expect(x >= 0 && x <= m.width && y >= 0 && y <= m.height).toBe(true);
    }
});

test('provinces start unowned with start morale and a known terrain', () => {
  const m = gen(3, 42);
  for (const p of m.provinces) {
    expect(p.owner).toBe(-1);
    expect(p.morale).toBe(80);
    expect(['plain', 'forest', 'mountain', 'coast']).toContain(p.terrain);
  }
  expect(m.provinces.some((p) => p.terrain === 'coast')).toBe(true);
  expect(m.provinces.some((p) => p.terrain !== 'coast')).toBe(true);
});

test('600 provinces generate in under 2 seconds', () => {
  const t = performance.now();
  gen(1, 600);
  expect(performance.now() - t).toBeLessThan(2000);
});
