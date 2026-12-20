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
