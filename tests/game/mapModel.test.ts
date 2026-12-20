import { WORLD } from '../../src/world/world';
import { NATION_PALETTE, nationColors, outlineOf, svgPath } from '../../src/game/mapModel';

test('a shape becomes one SVG path, each ring closed', () => {
  const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  expect(svgPath([[square]])).toBe('M0 0L10 0L10 10L0 10Z');
  expect(svgPath([[square], [square]])).toBe('M0 0L10 0L10 10L0 10ZM0 0L10 0L10 10L0 10Z');
});

test('nations that share a border never share a colour, and colours come from the earthy palette', () => {
  const colors = nationColors(WORLD);
  expect(colors.length).toBe(WORLD.nations.length);
  for (const c of colors) expect(NATION_PALETTE).toContain(c);
  for (const p of WORLD.provinces)
    for (const l of p.links) {
      const other = WORLD.provinces[l.to].nation;
      if (other !== p.nation && !l.sea) expect([p.nation, colors[p.nation]]).not.toEqual([p.nation, colors[other]]);
    }
});

test('the outline of a set of provinces is their union: two neighbours make one shape', () => {
  const p = WORLD.provinces.find((q) => q.links.some((l) => !l.sea && WORLD.provinces[l.to].nation === q.nation))!;
  const q = p.links.find((l) => !l.sea && WORLD.provinces[l.to].nation === p.nation)!.to;
  const both = outlineOf(WORLD, [p.id, q]);
  const area = (shape: typeof both) =>
    shape.reduce((s, poly) => s + poly.reduce((t, r, i) => {
      let a = 0;
      for (let k = 0, j = r.length - 1; k < r.length; j = k++) a += (r[j][0] + r[k][0]) * (r[j][1] - r[k][1]);
      return t + (i === 0 ? 1 : -1) * Math.abs(a / 2);
    }, 0), 0);
  const sum = area(WORLD.provinces[p.id].shape) + area(WORLD.provinces[q].shape);
  expect(Math.abs(area(both) - sum) / sum).toBeLessThan(0.02);
  expect(both.length).toBeLessThanOrEqual(WORLD.provinces[p.id].shape.length + WORLD.provinces[q].shape.length - 1);
});

import { visibleLabels } from '../../src/game/mapModel';

test('labels too small on screen are hidden, and of two that overlap only the bigger shows', () => {
  const labels = [
    { x: 0, y: 0, size: 100, text: 'TYSKLAND' },
    { x: 150, y: 20, size: 60, text: 'BELGIEN' }, // overlaps Tyskland
    { x: 5000, y: 0, size: 60, text: 'SPANIEN' }, // far away
    { x: 9000, y: 0, size: 10, text: 'MALTA' }, // too small
  ];
  expect([...visibleLabels(labels, 0.2, 10)].sort()).toEqual([0, 2]);
  // zoomed in far enough, the small one shows too; overlaps still hide
  expect([...visibleLabels(labels, 1.2, 10)].sort()).toEqual([0, 2, 3]);
});

import { labelAxis } from '../../src/game/mapModel';

test('a name follows the long axis of its country, always readable left to right or top to bottom', () => {
  const wide = labelAxis([{ x: 0, y: 0, w: 1 }, { x: 1000, y: 10, w: 1 }, { x: 500, y: 0, w: 1 }]);
  expect(Math.abs(wide.angle)).toBeLessThan(3);
  expect(wide.length).toBeGreaterThan(900);
  expect(wide.x).toBeCloseTo(500, 0);
  // falling to the right on screen (y grows downwards): positive angle
  expect(labelAxis([{ x: 0, y: 0, w: 1 }, { x: 1000, y: 1000, w: 1 }]).angle).toBeCloseTo(45, 0);
  expect(labelAxis([{ x: 0, y: 1000, w: 1 }, { x: 1000, y: 0, w: 1 }]).angle).toBeCloseTo(-45, 0);
  // tall country: reads top to bottom, never upside down
  const tall = labelAxis([{ x: 0, y: 0, w: 1 }, { x: 5, y: 1000, w: 1 }]);
  expect(tall.angle).toBeGreaterThan(80);
  expect(tall.angle).toBeLessThanOrEqual(90);
  // a lone province has no axis: horizontal
  expect(labelAxis([{ x: 3, y: 4, w: 1 }]).angle).toBe(0);
});

test('turned labels block the space they really cover', () => {
  const upright = { x: 0, y: 0, size: 100, text: 'NORGE', angle: 90 };
  const beside = { x: 400, y: 0, size: 60, text: 'SVERIGE' }; // clear of a vertical NORGE, would hit a horizontal one
  expect([...visibleLabels([upright, beside], 1, 10)].sort()).toEqual([0, 1]);
  expect([...visibleLabels([{ ...upright, angle: 0 }, beside], 1, 10)].sort()).toEqual([0]);
});

import { interiorPoints } from '../../src/game/mapModel';

test('points spread inside a shape, holes and outside left out, give its true spread', () => {
  const square: [number, number][] = [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]];
  const hole: [number, number][] = [[40, 40], [60, 40], [60, 60], [40, 60], [40, 40]];
  const pts = interiorPoints([[square, hole]], 10);
  expect(pts.length).toBeGreaterThan(80);
  expect(pts.every((p) => p.x > 0 && p.x < 100 && p.y > 0 && p.y < 100)).toBe(true);
  expect(pts.some((p) => p.x > 40 && p.x < 60 && p.y > 40 && p.y < 60)).toBe(false);
  // a 1000×100 strip: spread along about ten times the spread across
  const strip = labelAxis(interiorPoints([[[[0, 0], [1000, 0], [1000, 100], [0, 100], [0, 0]]]], 20));
  expect(strip.sdMajor / strip.sdMinor).toBeGreaterThan(8);
  expect(strip.sdMajor).toBeCloseTo(1000 / Math.sqrt(12), -1);
});

import { insideShapes } from '../../src/game/mapModel';

test('a point is inside a shape unless it falls outside or in a hole', () => {
  const square: [number, number][] = [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]];
  const hole: [number, number][] = [[40, 40], [60, 40], [60, 60], [40, 60], [40, 40]];
  expect(insideShapes([[square, hole]], 10, 10)).toBe(true);
  expect(insideShapes([[square, hole]], 50, 50)).toBe(false);
  expect(insideShapes([[square, hole]], 150, 50)).toBe(false);
});
