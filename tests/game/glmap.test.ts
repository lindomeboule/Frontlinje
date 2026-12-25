import { Camera } from '../../src/game/glmap/camera';
import { BorderField, FIELD_KM } from '../../src/game/glmap/field';
import { borderEdges, boxesOf, distanceTo, provinceAt, shoresOf, triangulate, type P } from '../../src/game/glmap/geom';
import { barShare, besideTown, covered, gatherArmies, layoutArmies, layoutMarks, layoutTowns, pieceScale, type Item } from '../../src/game/glmap/layout';
import { zoomBucket } from '../../src/game/map/lod';
import type { ProvinceMark } from '../../src/game/map/marks';
import { nationCapitals } from '../../src/game/map/towns';
import type { ArmyMarker } from '../../src/game/mapModel';
import { WORLD } from '../../src/world/world';

const ringArea = (r: P[]) => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0)) / 2;

describe('triangles', () => {
  test('coverEveryProvince', () => {
    const off: string[] = [];
    for (const p of WORLD.provinces)
      for (const poly of p.shape) {
        const t = triangulate(poly[0]);
        let sum = 0;
        for (let i = 0; i < t.length; i += 3) sum += ringArea([poly[0][t[i]], poly[0][t[i + 1]], poly[0][t[i + 2]]]);
        if (Math.abs(sum / ringArea(poly[0]) - 1) > 0.001) off.push(p.name);
        expect(Math.abs(sum / ringArea(poly[0]) - 1)).toBeLessThan(0.1);
      }
    // a few outlines in the world data cross themselves: a little of them is covered twice
    expect(off.length).toBeLessThan(10);
  });

  test('aHollowShapeKeepsItsHollow', () => {
    const u: P[] = [[0, 0], [10, 0], [10, 10], [7, 10], [7, 3], [3, 3], [3, 10], [0, 10], [0, 0]];
    const t = triangulate(u);
    const middles = Array.from({ length: t.length / 3 }, (_, i) => [0, 1].map((k) => (u[t[i * 3]][k] + u[t[i * 3 + 1]][k] + u[t[i * 3 + 2]][k]) / 3));
    expect(middles.some(([x, y]) => x > 3 && x < 7 && y > 3)).toBe(false);
  });
});

describe('border edges', () => {
  const edges = borderEdges(WORLD);
  const owner = (p: number) => (p < 0 ? -1 : WORLD.provinces[p].nation);
  const length = (e: { a: P; b: P }) => Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1]);

  test('nationsThatShareALandLinkShareABorder', () => {
    const met = new Set(edges.map((e) => [owner(e.province), owner(e.other)].sort((a, b) => a - b).join()));
    const missing = new Set<string>();
    for (const p of WORLD.provinces)
      for (const l of p.links) if (!l.sea && owner(l.to) !== p.nation && !met.has([p.nation, owner(l.to)].sort((a, b) => a - b).join())) missing.add([p.nation, owner(l.to)].map((n) => WORLD.nations[n].name).sort().join(' - '));
    // linked across a strait or a strip of someone else's land
    expect([...missing].sort()).toEqual(['Azerbaijan - Turkey', 'Egypt - Jordan', 'Egypt - Saudi Arabia', 'Mauritania - Morocco']);
  });

  test('noInlandLineIsTakenForCoast', () => {
    // a line with no neighbour is coast: together they are as long as the coastline (small gaps between countries aside)
    let coast = 0;
    for (const r of shoresOf(WORLD).shores) for (let i = 1; i < r.length; i++) coast += length({ a: r[i - 1], b: r[i] });
    const open = edges.filter((e) => e.other < 0).reduce((s, e) => s + length(e), 0);
    expect(open / coast).toBeGreaterThan(0.99);
    expect(open / coast).toBeLessThan(1.02);
  });
});

test('provinceAtFindsEveryProvinceByItsCapital', () => {
  const boxes = boxesOf(WORLD);
  const wrong = WORLD.provinces.filter((p) => provinceAt(WORLD, boxes, p.center[0], p.center[1]) !== p.id).length;
  expect(wrong).toBeLessThan(5); // a capital on the very shore can fall outside
  expect(provinceAt(WORLD, boxes, 10, 14000)).toBe(-1);
});

test('distanceToALine', () => {
  expect(distanceTo([[0, 0], [10, 0], [10, 10]], 5, 3)).toBe(3);
  expect(distanceTo([[0, 0], [10, 0], [10, 10]], 13, 14)).toBe(5);
});

describe('border field', () => {
  // four provinces in a row of 40 cells, 10 km a cell, sea on both sides
  const w = 60, h = 20, ids = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 10; x < 50; x++) ids[y * w + x] = Math.floor((x - 10) / 10);
  const km = (f: BorderField, x: number) => f.data[10 * w + x] * FIELD_KM;

  test('isTheWayToTheNearestBorderOrCoast', () => {
    const f = new BorderField(ids, w, h, 10, [0, 0, 1, 1]);
    expect(km(f, 29)).toBeLessThan(10); // the border between the nations
    expect(km(f, 20)).toBeGreaterThan(80); // two provinces of one nation: no border there
    expect(km(f, 0)).toBeGreaterThan(80); // out at sea
  });

  test('aConquestGivesTheSameFieldAsStartingOver', () => {
    const f = new BorderField(ids, w, h, 10, [0, 0, 1, 1]);
    f.refresh([200, 0, 300, 200], [0, 1, 1, 1]);
    expect([...f.data]).toEqual([...new BorderField(ids, w, h, 10, [0, 1, 1, 1]).data]);
  });
});

describe('camera', () => {
  const make = (cover = true) => {
    const c = new Camera({ width: 32000, height: 15000, maxScale: 1, cover });
    c.resize(1600, 900);
    return c;
  };
  const settle = (c: Camera) => {
    for (let i = 0; i < 400 && c.step(1 / 60, false); i++);
  };

  test('startsOverTheWholeWorld', () => {
    const c = make(), all = make(false);
    expect(c.s).toBeCloseTo(900 / (15000 * 1.06), 5);
    expect(all.s).toBeCloseTo(1600 / (32000 * 1.06), 5);
    expect(all.toPx(0, 7500)[0]).toBeGreaterThan(0);
    expect(all.toPx(32000, 7500)[0]).toBeLessThan(1600);
  });

  test('theZoomKeepsThePointUnderThePointer', () => {
    const c = make();
    const at = c.toKm(1000, 300);
    c.zoomBy(3, 1000, 300);
    settle(c);
    const [x, y] = c.toPx(...at);
    expect(x).toBeCloseTo(1000, 0);
    expect(y).toBeCloseTo(300, 0);
  });

  test('wheelStepsAddUpWhileItIsStillZooming', () => {
    const c = make(), s = c.s;
    c.zoomBy(2, 800, 450);
    c.step(1 / 60, false);
    c.zoomBy(2, 800, 450);
    settle(c);
    expect(c.s / s).toBeCloseTo(4, 2);
  });

  test('neverLeavesTheWorldOrItsLimits', () => {
    const c = make();
    c.zoomBy(1000, 0, 0);
    settle(c);
    expect(c.s).toBe(1);
    c.dragBy(1e7, 1e7, 0.016);
    expect(c.x).toBeGreaterThan(-200);
    settle(c);
    c.zoomBy(1e-6, 800, 450);
    settle(c);
    expect(c.s).toBeCloseTo(c.minScale, 6);
  });

  test('aFlightEndsAtItsGoalAndAPressStopsIt', () => {
    const c = make();
    c.flyTo(17000, 5000, 0.5, 0.9);
    settle(c);
    expect([c.x, c.y, c.s]).toEqual([17000, 5000, 0.5]);
    c.flyTo(20000, 6000, 0.3, 0.9);
    c.step(1 / 60, false);
    c.stop();
    expect(c.step(1 / 60, false)).toBe(false);
    c.flyTo(20000, 6000, 0.3, 0);
    expect(c.x).toBe(20000);
  });

  test('aThrownMapComesToRest', () => {
    const c = make();
    c.flyTo(16000, 7000, 0.5, 0);
    c.dragBy(-40, 0, 0.016);
    const x = c.x;
    settle(c);
    expect(c.x).toBeGreaterThan(x);
    expect(c.step(1 / 60, false)).toBe(false);
  });

  test('aNewWindowSizeKeepsTheWholeWorldWhole', () => {
    const c = make();
    c.resize(800, 900);
    expect(c.s).toBeCloseTo(c.minScale, 8);
  });
});

describe('what stands on the map', () => {
  const kinds = (items: Item[], kind: string) => items.filter((i) => i.pic.kind === kind);
  const sprites = (items: Item[]) => items.flatMap((i) => (i.pic.kind === 'sprite' ? [i.pic.name] : []));
  const towns = { world: WORLD, capitals: new Set(nationCapitals(WORLD)) };
  const army = (id: number, over: Partial<ArmyMarker> = {}): ArmyMarker => ({ id, x: 0, y: 0, color: '#336633', units: 5, side: 'self', inBattle: false, anchor: 1, lead: 'infantry', far: false, boat: false, title: 'Army', ...over });

  const around = (p: number) => ({ x0: WORLD.provinces[p].center[0] - 900, x1: WORLD.provinces[p].center[0] + 900, y0: WORLD.provinces[p].center[1] - 500, y1: WORLD.provinces[p].center[1] + 500 });
  const sweden = WORLD.nations.find((n) => n.name === 'Sweden')!;
  const texts = (items: Item[]) => items.flatMap((i) => (i.pic.kind === 'text' ? [i.pic.text] : []));

  test('onlyTheCapitalFliesAFlagThatOfItsHolder', () => {
    expect(layoutTowns(towns, zoomBucket(20), null)).toEqual([]);
    const near = layoutTowns({ ...towns, holderOf: (p) => ({ nation: p === sweden.capital ? 7 : 8, color: '#123456' }) }, zoomBucket(1), around(sweden.capital!));
    const here = near.filter((i) => WORLD.provinces.some((p) => sweden.provinces.includes(p.id) && p.center[0] === i.x && p.center[1] === i.y));
    expect(here.flatMap((i) => (i.pic.kind === 'flag' ? [i.pic.nation] : []))).toEqual([7]);
    // with an army on it the flag stands beside, the marker stays
    const flagAt = (occupied?: ReadonlySet<number>) => layoutTowns({ ...towns, occupied }, zoomBucket(1), around(sweden.capital!)).find((i) => i.pic.kind === 'flag' && i.x === WORLD.provinces[sweden.capital!].center[0])!.dx;
    expect(flagAt()).toBe(0);
    expect(flagAt(new Set([sweden.capital!]))).toBeLessThan(-30);
    expect(texts(near)).toContain('Stockholm');
    expect(texts(near)).toContain('Gotaland');
    expect(near.filter((i) => i.pic.kind === 'place').length).toBeGreaterThan(2);
  });

  test('aGovernmentThatHasMovedSitsInAProvinceWithItsOwnName', () => {
    const moved = sweden.provinces.find((p) => p !== sweden.capital)!;
    const near = texts(layoutTowns({ ...towns, capitals: new Set([moved]) }, zoomBucket(1), around(moved)));
    expect(near).toContain(WORLD.provinces[moved].name);
    expect(near).not.toContain('Stockholm');
  });

  test('aCountrysNameBehindSeveralFiguresIsLeftOut', () => {
    const name = { x: 0, y: 0, angle: 90, size: 80, text: 'SWEDEN' };
    expect(covered(name, [[0, 0]], 0.8)).toBe(true);
    const big = { ...name, angle: 0, size: 300, text: 'RUSSIA' };
    expect(covered(big, [[0, 0]], 0.8)).toBe(false);
    expect(covered(big, [[-600, 0], [-300, 50], [0, 0], [200, 0], [500, 90], [650, 0], [100, 0]], 0.8)).toBe(true);
    expect(covered(name, [[500, 0], [-500, 0], [0, 900]], 0.8)).toBe(false);
  });

  test('aHarbourShowsWhereItIsBuilt', () => {
    const p = sweden.provinces.find((q) => q !== sweden.capital)!, c = WORLD.provinces[p].center, box = { x0: c[0] - 1, x1: c[0] + 1, y0: c[1] - 1, y1: c[1] + 1 };
    expect(sprites(layoutTowns(towns, zoomBucket(2), box))).toEqual([]);
    expect(sprites(layoutTowns({ ...towns, harbours: new Set([p]) }, zoomBucket(2), box))).toEqual(['harbour']);
  });

  test('aStrangerIsLeftOutFromAfarUnlessItFightsOrIsSelected', () => {
    const list = [army(1), army(2, { side: 'enemy' }), army(3, { side: 'neutral' }), army(4, { side: 'neutral', inBattle: true }), army(5, { side: 'neutral' })];
    const ids = (kmPerPx: number) => layoutArmies(list, zoomBucket(kmPerPx), 5).pieces.map((p) => p.army.id);
    expect(ids(14)).toEqual([1, 2, 4, 5]);
    expect(ids(8)).toEqual([1, 2, 3, 4, 5]);
  });

  test('armiesOnOneSpotStandSideBySide', () => {
    // of one country they are one piece; the chosen one stands beside it
    expect(layoutArmies([army(1), army(2)], zoomBucket(2), null).pieces.map((p) => [p.army.stack, p.army.units])).toEqual([[[1, 2], 10]]);
    const [a, b] = layoutArmies([army(1), army(2)], zoomBucket(2), 2).pieces;
    expect(a.hit.x1).toBeLessThanOrEqual(b.hit.x0);
  });

  test('tagsThatWouldLieOnEachOtherAreLeftOut', () => {
    const at = (list: ArmyMarker[], selected: number | null = null) => {
      const l = layoutArmies(list, zoomBucket(1.4), selected);
      return { etas: l.pieces.filter((p) => kinds(p.items, 'eta').length).map((p) => p.army.id), goals: kinds(l.fixed, 'goal').length };
    };
    const march = (id: number, x: number, over: Partial<ArmyMarker> = {}) => army(id, { x, y: 0, anchor: undefined, eta: '100 h', goal: [900, 900], ...over });
    expect(at([march(1, 0), march(2, 10), march(3, 600)])).toEqual({ etas: [1, 3], goals: 1 });
    expect(at([march(1, 0), march(2, 10)], 2).etas).toEqual([2]);
    expect(at([march(1, 0), march(2, 600, { goal: [50, 900] })]).goals).toBe(2);
  });

  test('theChosenArmyStandsOutAndCrowdedPlatesGiveWay', () => {
    const on = (id: number, x: number, units: number, over: Partial<ArmyMarker> = {}) => army(id, { x, y: 0, anchor: undefined, units, plate: [['infantry', units], ['cavalry', 1]], eta: '1 h', goal: [900, 900], ...over });
    const list = [on(1, 0, 1), on(2, 12, 9), on(3, 24, 1, { side: 'enemy' }), on(4, 700, 1)];
    const show = (selected: number | null) => {
      const l = layoutArmies(list, zoomBucket(1), selected), of = (f: (items: Item[]) => boolean) => l.pieces.filter((p) => f(p.items)).map((p) => p.army.id);
      return { plates: of((i) => kinds(i, 'plate').length > 0), faint: of((i) => i.some((x) => x.faint)), etas: of((i) => kinds(i, 'eta').length > 0), goals: kinds(l.fixed, 'goal').length };
    };
    expect(show(null)).toEqual({ plates: [2, 4], faint: [], etas: [2, 4], goals: 1 });
    expect(show(1)).toEqual({ plates: [1], faint: [2, 4], etas: [1], goals: 1 });
  });

  test('thoseWhoMarchTheSameWayAreOneAndTheirArrowsAreLaidOnce', () => {
    const leg = { a: [0, 0] as [number, number], b: [900, 0] as [number, number], track: false, sail: false };
    const go = (id: number, x: number, over: Partial<ArmyMarker> = {}) => army(id, { x, anchor: undefined, units: 1, plate: [['infantry', 1]], marching: [900, 0], legs: [{ ...leg, from: x / 900 }], goal: [900, 0], eta: '1 h', movable: true, ...over });
    const show = (list: ArmyMarker[], selected: number | null = null) => layoutArmies(list, zoomBucket(1), selected);
    const one = show([go(1, 100), go(2, 120), go(3, 140)]);
    expect(one.pieces.map((p) => p.army)).toMatchObject([{ units: 3, stack: [1, 2, 3], movable: true }]);
    expect(kinds(one.pieces[0].items, 'plate')).toEqual([]); // of one kind: a number is enough
    expect(kinds(show([go(1, 100)], 1).pieces[0].items, 'plate')).toHaveLength(1);
    const arrows = kinds(one.fixed, 'heading').length;
    expect(arrows).toBeGreaterThan(5);
    expect(kinds(show([go(1, 100), go(2, 700)]).fixed, 'heading').length).toBe(arrows);
    // they move: each to where the next one set out, the first comes up and the last fades away
    const road = show([go(1, 100)]).fixed.filter((i) => i.pic.kind === 'heading');
    expect(road.map((i) => i.slide!.first)).toEqual(road.map((_, n) => n === 0));
    expect(road.map((i) => i.slide!.last)).toEqual(road.map((_, n) => n === road.length - 1));
    for (let n = 1; n < road.length; n++) expect(road[n - 1].slide!.km).toBeCloseTo(Math.hypot(road[n].x - road[n - 1].x, road[n].y - road[n - 1].y));
    // of two on one road the one ahead does not break the row
    expect(show([go(2, 700), go(1, 100)]).fixed.filter((i) => i.slide?.first)).toHaveLength(1);
    // another goal, a battle or the chosen one: on its own
    expect(show([go(1, 100), go(2, 120, { goal: [0, 900] }), go(3, 130, { inBattle: true }), go(4, 140)], 4).pieces).toHaveLength(4);
  });

  test('theGoalIsWrittenClearOfWhatStandsBesideTheTown', () => {
    const [x, y] = WORLD.provinces[0].center, there = { world: WORLD, capitals: new Set<number>(), occupied: new Set<number>(), quiet: false }, b = zoomBucket(2);
    const dx = (t: Parameters<typeof besideTown>[0]) => layoutArmies([army(1, { goal: [x, y], eta: '1 h' })], b, 1, false, false, false, besideTown(t, b)).fixed.find((i) => i.pic.kind === 'goal')!.dx;
    expect(dx(there)).toBe(0);
    expect(dx({ ...there, marks: [{ id: 0, x, y, buildings: [], resource: 'food', place: 'harbour' } as never] })).toBeGreaterThan(38);
    expect(dx({ ...there, capitals: new Set([0]) })).toBeGreaterThan(20);
    expect(dx({ ...there, capitals: new Set([0]), occupied: new Set([0]) })).toBe(0); // the flag is on the other side of an army
  });

  test('aPieceShowsWhatIsKnownOfTheArmy', () => {
    const show = (over: Partial<ArmyMarker>) => layoutArmies([army(1, over)], zoomBucket(2), null).pieces[0].items;
    expect(sprites(show({ far: true, units: undefined, size: 'large' }))).toEqual(['unknown']);
    expect(sprites(show({ far: true, boat: true }))).toEqual(['ship']);
    expect(sprites(show({ inBattle: true }))).toEqual(['soldier', 'battle']);
    expect(kinds(show({ marching: [100, 100] }), 'arrow')[0]).toMatchObject({ angle: expect.closeTo(45), nudge: true });
    expect(kinds(show({ eta: '5 h' }), 'eta').length).toBe(1);
    expect(kinds(show({ digging: 0.5 }), 'bar').length).toBe(1);
  });

  test('piecesAreSmallerFromAfar', () => {
    expect(pieceScale(26)).toBeLessThan(pieceScale(8));
    expect(pieceScale(8)).toBeLessThan(pieceScale(4));
    expect(pieceScale(1)).toBe(pieceScale(3)); // closer gives room, not bigger pieces
  });

  test('buildingsShowCloseUpAndAFortressIsARingBefore', () => {
    const mark: ProvinceMark = { id: 1, x: 0, y: 0, resource: 'iron', buildings: ['fortress'], construction: { building: 'barracks', progress: 0.5 }, bonus: 0, fieldworks: true };
    const at = (kmPerPx: number, mode: 'nations' | 'goods' = 'nations') => layoutMarks([mark], zoomBucket(kmPerPx), null, mode, new Map());
    expect(sprites(at(2))).toEqual(['iron', 'fortress', 'fieldworks', 'barracks_build']);
    expect(kinds(at(2), 'bar').length).toBe(1);
    expect(at(3.2).map((i) => i.pic.kind)).toEqual(['fortRing']);
    expect(at(20)).toEqual([]);
    expect(sprites(at(8, 'goods'))).toEqual(['iron']);
  });

  test('barsGrowInSteps', () => {
    expect(barShare(0)).toBe(1 / 16);
    expect(barShare(0.51)).toBe(0.5);
    expect(barShare(2)).toBe(1);
  });
});

describe('armies too close to be told apart', () => {
  const at = (id: number, x: number, over: Partial<ArmyMarker> = {}): ArmyMarker => ({ id, x, y: 0, color: '#333', units: 2, side: 'self', inBattle: false, lead: 'infantry', far: false, boat: false, title: '', movable: true, plate: [['infantry', 2]], power: 4, ...over });
  test('are drawn as one with all their units, and parted again close by', () => {
    const list = [at(1, 0), at(2, 40, { units: 5, plate: [['cavalry', 5]], power: 15 }), at(3, 900)];
    const far = gatherArmies(list, 4, null);
    expect(far.map((a) => a.id)).toEqual([2, 3]);
    expect(far[0]).toMatchObject({ units: 7, power: 19, gathered: 2, plate: [['cavalry', 5], ['infantry', 2]] });
    expect(far[0].movable).toBeUndefined(); // a drag would not know which one is meant
    expect(gatherArmies(list, 1, null)).toEqual(list);
  });
  test('the chosen one, one in battle and those of others keep to themselves', () => {
    expect(gatherArmies([at(1, 0), at(2, 10)], 4, 1)).toHaveLength(2);
    expect(gatherArmies([at(1, 0), at(2, 10, { inBattle: true })], 4, null)).toHaveLength(2);
    expect(gatherArmies([at(1, 0), at(2, 10, { color: '#999', side: 'enemy' })], 4, null)).toHaveLength(2);
    expect(gatherArmies([at(1, 0), at(2, 10, { units: undefined, size: 'small' })], 4, null)[0]).toMatchObject({ gathered: 2, size: 'large' });
  });
});
