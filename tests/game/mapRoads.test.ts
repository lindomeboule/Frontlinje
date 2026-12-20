import { WORLD } from '../../src/world/world';
import { roadCurve, trackCurve, legPath, legPoint, buildLines } from '../../src/game/map/roads';
import { townSpots, townNames, layoutNames, capitalMark, nationCapitals, coastalProvinces, fitName } from '../../src/game/map/towns';
import { lodFor, capitalNamesShown, markPx } from '../../src/game/map/lod';

function inRing(ring: number[][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inPolygon(poly: number[][][], x: number, y: number): boolean {
  if (!inRing(poly[0], x, y)) return false;
  for (let h = 1; h < poly.length; h++) if (inRing(poly[h], x, y)) return false;
  return true;
}

/** the polygon a province's towns must lie in: the piece of land its centre is on, else its biggest */
function mainland(p: (typeof WORLD.provinces)[number]) {
  const area = (r: number[][]) => {
    let v = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) v += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
    return Math.abs(v) / 2;
  };
  return p.shape.reduce((a, b) => (area(b[0]) > area(a[0]) ? b : a));
}

test('townSpotsInsidePolygon: two points inside the polygon, the same every time', () => {
  const step = Math.floor(WORLD.provinces.length / 50);
  for (let i = 0; i < 50; i++) {
    const p = WORLD.provinces[i * step];
    const input = { polygon: mainland(p), center: p.center, id: p.id };
    const a = townSpots(input);
    expect(a).toHaveLength(2);
    for (const [x, y] of a) expect(inPolygon(input.polygon, x, y)).toBe(true);
    expect(townSpots(input)).toEqual(a);
    expect(townSpots({ ...input })).toEqual(a);
  }
});

test('towns lie inside their province in every province of the world', () => {
  for (const p of WORLD.provinces) {
    const poly = mainland(p);
    const spots = townSpots({ polygon: poly, center: p.center, id: p.id });
    expect(spots).toHaveLength(2);
    for (const [x, y] of spots) expect(inPolygon(poly, x, y)).toBe(true);
  }
});

test('town names come from the name maker, the same for a province every time', () => {
  expect(townNames(5)).toEqual(townNames(5));
  expect(townNames(5)).toHaveLength(2);
  expect(townNames(5)[0]).not.toBe(townNames(6)[0] + 'x');
  expect(new Set(WORLD.provinces.slice(0, 40).flatMap((p) => townNames(p.id))).size).toBeGreaterThan(40);
});

test('roadAndTrackCurvesDiffer: the same two points give two lines, and a line reads the same both ways', () => {
  const a: [number, number] = [100, 200], b: [number, number] = [400, 260];
  expect(roadCurve(a, b)).not.toBe(trackCurve(a, b));
  expect(roadCurve(a, b)).toMatch(/^M[\d.\- ]+Q[\d.\- ]+$/);
  // the control points lie on opposite sides of the chord
  const ctl = (d: string) => d.split('Q')[1].trim().split(/\s+/).slice(0, 2).map(Number);
  const side = (c: number[]) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  expect(side(ctl(roadCurve(a, b)))).toBe(-side(ctl(trackCurve(a, b))));
  expect(ctl(roadCurve(a, b))).toEqual(ctl(roadCurve(b, a)));
  // a step along it starts where the leg starts and ends at its far end
  expect(legPoint(a, b, 0, 'road')).toEqual(a);
  expect(legPoint(a, b, 1, 'track')).toEqual(b);
  expect(legPath(a, b, 'road')).toBe(roadCurve(a, b));
  expect(legPath(a, b, 'track', 0.5).startsWith('M')).toBe(true);
});

test('lines: every land link once as a road, about half with a track, sea links apart', () => {
  const l = buildLines(WORLD);
  const count = (d: string) => (d.match(/M/g) ?? []).length;
  const land = WORLD.provinces.reduce((s, p) => s + p.links.filter((x) => !x.sea).length, 0) / 2;
  const sea = WORLD.provinces.reduce((s, p) => s + p.links.filter((x) => x.sea).length, 0) / 2;
  expect(count(l.roads)).toBe(land);
  expect(count(l.sea)).toBe(sea);
  expect(count(l.tracks)).toBeGreaterThan(land * 0.4);
  expect(count(l.tracks)).toBeLessThan(land * 0.6);
  // hiding a province leaves out its lines
  const hidden = buildLines(WORLD, new Set([0]));
  expect(count(hidden.roads)).toBeLessThan(count(l.roads));
});

test('lodHidesDetailAtWorldZoom: only the capitals show when the whole world is in view', () => {
  const world = { towns: false, capitals: true, symbols: false, goods: false, split: false };
  expect(lodFor(26)).toEqual(world); // 1280 px across the world
  expect(lodFor(90)).toEqual(world); // a phone
  expect(capitalNamesShown(26)).toBe(false);
  // names from middle zoom, towns only at the closest
  expect(capitalNamesShown(8)).toBe(true);
  expect(lodFor(8).towns).toBe(false);
  expect(lodFor(2).towns).toBe(true);
  expect(lodFor(2).capitals).toBe(true);
  expect(lodFor(10).symbols).toBe(true);
  expect(lodFor(10).goods).toBe(true);
});

test('capital marks stay small when the world is in view and grow as you come close', () => {
  expect(markPx(90, false)).toBeLessThan(markPx(26, false));
  expect(markPx(26, false)).toBeLessThan(markPx(2, false));
  expect(markPx(26, true)).toBeGreaterThan(markPx(26, false));
  const m = capitalMark('province', 100, 100, 10, false);
  expect(m.body.length).toBeGreaterThan(5);
  const coast = capitalMark('province', 100, 100, 10, true);
  expect(coast.quay).not.toBe('');
  expect(m.quay).toBe('');
});

test('every nation has a capital in its own land, and coastal provinces are found', () => {
  const caps = nationCapitals(WORLD);
  expect(caps).toHaveLength(WORLD.nations.length);
  caps.forEach((c, n) => expect(WORLD.nations[n].provinces).toContain(c));
  const coast = coastalProvinces(WORLD);
  expect(coast.size).toBeGreaterThan(100);
  expect(coast.size).toBeLessThan(WORLD.provinces.length);
});

test('names fit or are cut short, never longer than the room', () => {
  const longest = WORLD.provinces.reduce((a, b) => (b.name.length > a.length ? b.name : a), '');
  expect(longest.length).toBeGreaterThan(40);
  for (const room of [4, 8, 12, 20, 30]) {
    const t = fitName(longest, room);
    expect(t.length).toBeLessThanOrEqual(room);
  }
  expect(fitName('Westwick', 12)).toBe('Westwick');
  expect(fitName(longest, 12).endsWith('…')).toBe(true);
  expect(fitName(longest, 3)).toBe('');
});

test('name layout drops a name that would land on a better one, and keeps order of priority', () => {
  const items = [
    { id: 1, text: 'Alpha', x: 0, y: 0, rank: 0 },
    { id: 2, text: 'Beta', x: 5, y: 1, rank: 1 }, // right on top of Alpha
    { id: 3, text: 'Gamma', x: 400, y: 0, rank: 2 },
  ];
  const shown = layoutNames(items, 1, 10).map((s) => s.id);
  expect(shown).toEqual([1, 3]);
  const first = layoutNames([items[1], items[0]], 1, 10).map((s) => s.id);
  expect(first[0]).toBe(1); // lower rank first
});
