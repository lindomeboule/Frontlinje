import { pointInPolygon, scatter, wobblyEdge } from '../../src/ui/terrainArt';

const a: [number, number] = [10, 20];
const b: [number, number] = [70, 45];

test('a wobbly border starts and ends where the straight one did', () => {
  const pts = wobblyEdge(a, b);
  expect(pts[0]).toEqual(a);
  expect(pts[pts.length - 1]).toEqual(b);
  expect(pts.length).toBeGreaterThan(4);
});

test('a wobbly border is not straight but stays near the straight line', () => {
  const pts = wobblyEdge(a, b);
  const len = Math.sqrt(60 * 60 + 25 * 25);
  const off = pts.map(([x, y]) => Math.abs((x - 10) * 25 - (y - 20) * 60) / len);
  expect(Math.max(...off)).toBeGreaterThan(0.5);
  expect(Math.max(...off)).toBeLessThan(len * 0.2);
});

test('both provinces sharing a border get exactly the same line', () => {
  const there = wobblyEdge(a, b);
  const back = wobblyEdge(b, a);
  expect(back).toEqual([...there].reverse());
});

test('the same border is drawn the same way every time', () => {
  expect(wobblyEdge(a, b)).toEqual(wobblyEdge([10, 20], [70, 45]));
});

test('a very short border is left straight', () => {
  expect(wobblyEdge([0, 0], [1, 1])).toEqual([[0, 0], [1, 1]]);
});

const square: [number, number][] = [[0, 0], [100, 0], [100, 100], [0, 100]];

test('pointInPolygon tells inside from outside', () => {
  expect(pointInPolygon([50, 50], square)).toBe(true);
  expect(pointInPolygon([150, 50], square)).toBe(false);
});

test('scattered terrain marks are inside the province, away from its name, and repeatable', () => {
  const pts = scatter(square, [50, 50], 12, 7, 15);
  expect(pts.length).toBe(12);
  for (const p of pts) {
    expect(pointInPolygon(p, square)).toBe(true);
    expect(Math.abs(p[0] - 50) > 15 || Math.abs(p[1] - 50) > 15 * 0.6).toBe(true);
  }
  expect(scatter(square, [50, 50], 12, 7, 15)).toEqual(pts);
  expect(scatter(square, [50, 50], 12, 8, 15)).not.toEqual(pts);
});
