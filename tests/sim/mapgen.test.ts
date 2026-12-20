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

function area(poly: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
}

test.each([[1, 42], [9, 42], [2, 600]])('seed %i, %i provinces: the land is a continent, not a filled rectangle', (seed, n) => {
  const m = gen(seed, n);
  const land = m.provinces.reduce((sum, p) => sum + area(p.polygon), 0);
  expect(land).toBeLessThan(m.width * m.height * 0.8);
  expect(land).toBeGreaterThan(m.width * m.height * 0.3);
});

test.each([[1, 42], [4, 600]])('seed %i, %i provinces: coast provinces are exactly those that border the sea', (seed, n) => {
  const m = gen(seed, n);
  const uses = new Map<string, number>();
  const sides = (p: { polygon: [number, number][] }) =>
    p.polygon
      .map((a, i) => [a, p.polygon[(i + 1) % p.polygon.length]] as const)
      .filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1])
      .map(([a, b]) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`));
  for (const p of m.provinces) for (const k of sides(p)) uses.set(k, (uses.get(k) ?? 0) + 1);
  for (const p of m.provinces) expect([p.id, p.terrain === 'coast']).toEqual([p.id, sides(p).some((k) => uses.get(k) === 1)]);
});

test('the land reaches all four sides of the map box', () => {
  const m = gen(3, 42);
  const xs = m.provinces.flatMap((p) => p.polygon.map((q) => q[0]));
  const ys = m.provinces.flatMap((p) => p.polygon.map((q) => q[1]));
  expect([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]).toEqual([0, 0, m.width, m.height]);
});
