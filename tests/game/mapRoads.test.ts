import { WORLD } from '../../src/world/world';
import { roadCurve, trackCurve, legPath, legPoint, buildLines, riverPath } from '../../src/game/map/roads';
import { routeLegs, trackNeighbours, marchStart, trackMarchOrders } from '../../src/game/map/routeOrders';
import { createWorldGame } from '../../src/sim/worldSetup';
import { applyOrder, type Order } from '../../src/sim';
import { hasTrack } from '../../src/sim/tracks';
import { townSpots, townNames, layoutNames, capitalMark, nationCapitals, coastalProvinces, fitName, mainlandOf, capitalName, describeMarks } from '../../src/game/map/towns';
import { lodFor, capitalNamesShown, markPx, NAMES_FROM_KM_PER_PX, capitalAsDot, CAPITAL_SPRITE_MIN_PROVINCE_PX } from '../../src/game/map/lod';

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

const mainland = (p: (typeof WORLD.provinces)[number]) => mainlandOf(p.shape);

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
  const world = { towns: false, symbols: false };
  expect(lodFor(26)).toEqual(world); // 1280 px across the world
  expect(lodFor(90)).toEqual(world); // a phone
  expect(capitalNamesShown(26)).toBe(false);
  // names from middle zoom, towns only at the closest
  expect(capitalNamesShown(8)).toBe(true);
  expect(lodFor(8).towns).toBe(false);
  expect(lodFor(2).towns).toBe(true);
  expect(lodFor(10).symbols).toBe(true);
});

test('capital marks stay small when the world is in view and grow as you come close', () => {
  expect(markPx(90, false)).toBeLessThan(markPx(26, false));
  expect(markPx(26, false)).toBeLessThan(markPx(2, false));
  expect(markPx(26, true)).toBeGreaterThan(markPx(26, false));
});

test('a mark is a descriptor: kind, quay on coastal ones, a nation capital larger', () => {
  const caps = nationCapitals(WORLD);
  const coast = coastalProvinces(WORLD);
  const marks = describeMarks(WORLD, new Set(caps), coast, 26);
  const byId = new Map(marks.filter((m) => m.kind !== 'town').map((m) => [m.id, m]));
  expect(byId.size).toBe(WORLD.provinces.length);
  for (const [id, m] of byId) {
    expect(m.kind).toBe(caps.includes(id) ? 'nationCapital' : 'capital');
    expect(m.quay).toBe(coast.has(id) ? 'quay' : null);
    expect(m.x).toBe(WORLD.provinces[id].center[0]);
    expect(m.size).toBe(markPx(26, m.kind === 'nationCapital'));
  }
  expect(markPx(26, true)).toBeGreaterThan(markPx(26, false));
  expect(capitalMark('town', 1, 2, true, 5).quay).toBeNull();
  expect(capitalMark('capital', 1, 2, true, 5)).toEqual({ x: 1, y: 2, kind: 'capital', quay: 'quay', size: 5 });
  // small towns only when asked for
  expect(describeMarks(WORLD, new Set(caps), coast, 2, undefined, true).filter((m) => m.kind === 'town')).toHaveLength(WORLD.provinces.length * 2);
});

test('capital names: from middle zoom, only whole ones; a name that does not fit is left out, never cut', () => {
  const mid = NAMES_FROM_KM_PER_PX;
  expect(capitalNamesShown(mid)).toBe(true);
  expect(capitalNamesShown(mid + 1)).toBe(false);
  const px = (p: (typeof WORLD.provinces)[number]) => Math.sqrt(p.areaKm2) / mid;
  const shown = WORLD.provinces.filter((p) => capitalName(p.name, false, px(p), mid) !== '');
  for (const p of shown) expect(capitalName(p.name, false, px(p), mid)).toBe(p.name);
  for (const p of WORLD.provinces) expect(capitalName(p.name, false, px(p), mid).endsWith('…')).toBe(false);
  expect(capitalName('Chad', false, 14, mid)).toBe('Chad');
  const longest = WORLD.provinces.reduce((a, b) => (b.name.length > a.length ? b.name : a), '');
  expect(capitalName(longest, false, 3, mid)).toBe('');
  // closer in, with the room, the same name stands whole
  expect(capitalName('Inner West Sweden', false, 80, 3)).toBe('Inner West Sweden');
  // a nation capital whose name fits keeps it even in a small province; nothing is shown when zoomed out
  expect(capitalName('Northwest Germany', true, 14, mid)).toBe('Northwest Germany');
  expect(capitalName(longest, true, 14, mid)).toBe('');
  expect(capitalName('Chad', true, 50, mid + 1)).toBe('');
});

test('every nation has a capital in its own land, and coastal provinces are found', () => {
  const caps = nationCapitals(WORLD);
  expect(caps).toHaveLength(WORLD.nations.length);
  caps.forEach((c, n) => expect(WORLD.nations[n].provinces).toContain(c));
  const coast = coastalProvinces(WORLD);
  expect(coast.size).toBeGreaterThan(100);
  expect(coast.size).toBeLessThan(WORLD.provinces.length);
});

test('a name fits whole or is left out: never cut, never longer than the room', () => {
  const longest = WORLD.provinces.reduce((a, b) => (b.name.length > a.length ? b.name : a), '');
  expect(longest.length).toBeGreaterThan(14);
  for (const room of [4, 8, 12, longest.length - 1]) {
    const t = fitName(longest, room);
    expect(t).toBe('');
  }
  expect(fitName(longest, longest.length)).toBe(longest);
  expect(fitName('Westwick', 12)).toBe('Westwick');
  expect(fitName('Westwickshire', 12)).toBe('');
});

test('ordinary capitals are dots until the province is about 40 px across; nation capitals keep their sprite', () => {
  expect(CAPITAL_SPRITE_MIN_PROVINCE_PX).toBe(40);
  expect(capitalAsDot(17)).toBe(true); // a province at 8 km/px
  expect(capitalAsDot(39.9)).toBe(true);
  expect(capitalAsDot(40)).toBe(false);
  expect(capitalAsDot(80)).toBe(false);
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

test('a name an army would hide moves aside, and never onto another name', () => {
  const name = { id: 1, text: 'Halland', x: 0, y: 0, rank: 1 }, army = { x0: -12, x1: 12, y0: -60, y1: 4 };
  expect(layoutNames([name], 1, 10, [])[0]).toBe(name);
  const [down] = layoutNames([name], 1, 10, [army]);
  expect([down.x, down.y > 5]).toEqual([0, true]);
  const both = layoutNames([{ ...name, id: 2, x: 0, y: 12, rank: 0 }, name], 1, 10, [army]);
  expect(both).toHaveLength(2);
  expect(both[1].x).not.toBe(0);
});

// ---- the choice of route ----

function game() {
  return createWorldGame(WORLD, { seed: 1, human: 0 });
}
const run = (g: ReturnType<typeof game>, orders: Order[]) => orders.map((o) => applyOrder(g, o).ok);

test('a standing army: the track is chosen for the first step', () => {
  const g = game();
  const army = g.armies.find((a) => a.owner === 0)!;
  const to = g.provinces[army.at].neighbors.find((e) => !e.sea)!.to;
  // a track beside this road, whatever the map has
  g.provinces[army.at].neighbors.find((e) => e.to === to)!.track = true;
  expect(marchStart(army)).toEqual({ from: army.at, step: 0 });
  expect(run(g, trackMarchOrders(0, army, to))).toEqual([true, true]);
  expect(army.path).toEqual([to]);
  expect(army.routes).toEqual(['track']);
});

test('a marching army: the step it is on is never offered, the track goes on step 1 of the new path', () => {
  const g = game();
  const army = g.armies.find((a) => a.owner === 0)!;
  let b = -1, c = -1;
  for (const e of g.provinces[army.at].neighbors) {
    const next = g.provinces[e.to].neighbors.find((f) => f.track && f.to !== army.at);
    if (next && hasTrack(g, army.at, e.to)) (b = e.to), (c = next.to);
    if (b >= 0) break;
  }
  if (b < 0) for (const e of g.provinces[army.at].neighbors) { const n = g.provinces[e.to].neighbors.find((f) => f.track && f.to !== army.at); if (n) { b = e.to; c = n.to; break; } }
  expect(b).toBeGreaterThanOrEqual(0);
  army.path = [b];
  army.routes = ['road'];
  army.progressM = 1000;
  expect(marchStart(army)).toEqual({ from: b, step: 1 });
  const orders = trackMarchOrders(0, army, c);
  expect(orders[1]).toMatchObject({ type: 'route', step: 1, route: 'track' });
  expect(run(g, orders)).toEqual([true, true]);
  expect(army.path).toEqual([b, c]);
  expect(army.routes).toEqual(['road', 'track']);
  // the sim itself refuses to change the step being walked, so the UI must not ask
  if (hasTrack(g, army.at, b)) expect(applyOrder(g, { type: 'route', nation: 0, army: army.id, step: 0, route: 'track' }).ok).toBe(false);
});

test('routes missing (an old save) count as road; a march under way draws from where it is', () => {
  const g = game();
  const army = g.armies.find((a) => a.owner === 0)!;
  const e = g.provinces[army.at].neighbors[0];
  const next = g.provinces[e.to].neighbors.find((f) => f.to !== army.at)!;
  army.path = [e.to, next.to];
  army.progressM = e.km * 500;
  delete army.routes;
  const legs = routeLegs(g, army);
  expect(legs).toHaveLength(2);
  expect(legs.every((l) => !l.track)).toBe(true);
  expect(legs[0].from).toBeCloseTo(0.5, 2);
  expect(legs[1].from).toBe(0);
  army.routes = ['road', 'track'];
  expect(routeLegs(g, army).map((l) => l.track)).toEqual([false, true]);
});

test('track neighbours are the land links with a track', () => {
  for (const p of WORLD.provinces.slice(0, 200)) {
    const t = trackNeighbours(WORLD, p.id);
    for (const to of t) expect(p.links.find((l) => l.to === to)?.sea).toBeUndefined();
    expect(t).toHaveLength(p.links.filter((l) => !l.sea && l.track).length);
  }
});

test('riverPath draws each river as one polyline', () => {
  expect(riverPath([[[0, 0], [10, 0], [10, 10]]])).toBe('M0 0L10 0L10 10');
  expect(riverPath([[[0, 0], [10, 0]], [[5, 5], [6, 6]]])).toBe('M0 0L10 0M5 5L6 6');
  expect(riverPath([])).toBe('');
});

test('a paved track is drawn as a road along the track\'s curve', () => {
  const plain = buildLines(WORLD);
  // a track link of the world
  let pair: [number, number] | null = null;
  for (const p of WORLD.provinces) {
    const l = p.links.find((m) => m.track && !m.sea);
    if (l) { pair = [Math.min(p.id, l.to), Math.max(p.id, l.to)]; break; }
  }
  expect(pair).not.toBeNull();
  const curve = trackCurve(WORLD.provinces[pair![0]].center, WORLD.provinces[pair![1]].center);
  expect(plain.tracks).toContain(curve);
  expect(plain.roads).not.toContain(curve);
  const paved = buildLines(WORLD, undefined, [pair!]);
  expect(paved.roads).toContain(curve);
  expect(paved.tracks).not.toContain(curve);
  // out of sight it is not drawn at all
  const hidden = buildLines(WORLD, new Set([pair![0]]), [pair!]);
  expect(hidden.roads).not.toContain(curve);
});

test('a capital with a harbour shows the harbour instead of the quay', () => {
  const caps = new Set(nationCapitals(WORLD));
  const coast = coastalProvinces(WORLD);
  const id = [...coast].find((c) => !caps.has(c))!;
  const at = (harbours?: ReadonlySet<number>) => describeMarks(WORLD, caps, coast, 26, undefined, false, harbours).find((m) => m.id === id && m.kind !== 'town')!;
  expect(at().quay).toBe('quay');
  expect(at(new Set([id])).quay).toBe('harbour');
  expect(at(new Set([id + 1])).quay).toBe('quay');
  // a town never has either
  expect(capitalMark('town', 1, 2, true, 5, true).quay).toBeNull();
});
