import { armyMarker, etaLabel, hoursLeft, leadType, markSlots, marksVisible, pieceBoxes, slotBoxes, nameBox, type SlotBox } from '../../src/game/map/marks';
import { goodsPx, nationFillOpacity, nationSides, provinceFills, SIDE_COLOR, sideOf, type Side } from '../../src/game/map/relations';
import { applyOrder } from '../../src/sim/orders';
import { viewFor } from '../../src/sim/view';
import type { Building, Relation, UnitType } from '../../src/sim/types';
import { tiny } from '../sim/helpers';

// a small view: three provinces 30 km apart, speed 1000 m a step (6 steps an hour), province 0 owned by nation 0
function lineView(over: Record<string, unknown> = {}) {
  const prov = (id: number, owner = 0, buildings: Building[] = []) => ({
    id,
    owner,
    buildings,
    center: [id * 30, 0] as [number, number],
    neighbors: [id - 1, id + 1].filter((n) => n >= 0 && n <= 2).map((to) => ({ to, km: 30 })),
  });
  return { provinces: [prov(0), prov(1), prov(2)], ...over } as never;
}
const army = (o: Record<string, unknown>) =>
  ({ id: 0, owner: 0, at: 0, path: [], progressM: 0, inBattle: false, onTrack: false, speedM: 1000, ...o }) as never;

test('hoursLeftSumsRemainingSteps', () => {
  // step 0: 30 km road, 15 000 m walked -> 15 steps; step 1: 30 km by track at half pace -> 60 steps; 75 steps = 12.5 h
  const h = hoursLeft(lineView(), army({ path: [1, 2], routes: ['road', 'track'], progressM: 15000 }));
  expect(h).toBeCloseTo(12.5, 5);
});

test('hoursLeftNullWhenStanding', () => {
  expect(hoursLeft(lineView(), army({ path: [] }))).toBeNull();
  // a distant army does not tell its pace
  expect(hoursLeft(lineView(), army({ path: [1], speedM: undefined }))).toBeNull();
});

test('hoursLeftRailwayOnOwnLandDoublesThePace', () => {
  const v = lineView();
  (v as { provinces: { buildings: Building[] }[] }).provinces[0].buildings = ['railway'];
  expect(hoursLeft(v, army({ path: [1] }))).toBeCloseTo(30 / 2 / 6, 5);
});

test('etaLabelFormats', () => {
  expect(etaLabel(0.4)).toBe('under 1 h');
  expect(etaLabel(5.2)).toBe('5 h');
  expect(etaLabel(1)).toBe('1 h');
});

test('enemyMarchShowsNoGoal', () => {
  const g = tiny();
  g.armies[1].at = 2;
  applyOrder(g, { type: 'move', nation: 1, army: 1, to: 0 });
  const view = viewFor(g, 0);
  const a = view.armies.find((x) => x.id === 1)!;
  expect(a.path).toEqual([1]); // only the next step is sent
  const m = armyMarker(view, a, { selected: false, canOrder: false });
  expect(m.side).toBe('enemy');
  expect('goal' in m && m.goal !== undefined).toBe(false);
  expect('eta' in m && m.eta !== undefined).toBe(false);
  expect(m.legs).toBeUndefined();
  expect(m.marching).toEqual(view.provinces[1].center); // the arrow toward the next province
});

test('ownMarchShowsGoalAndTime', () => {
  const g = tiny();
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  const view = viewFor(g, 0);
  const m = armyMarker(view, view.armies.find((x) => x.id === 0)!, { selected: false, canOrder: true });
  expect(m.side).toBe('self');
  expect(m.goal).toEqual(view.provinces[1].center);
  expect(m.eta).toMatch(/h$/);
  expect(m.legs?.length).toBe(1);
  expect(m.route).toBeUndefined(); // the gold line is for the selected army only
});

test('sideOfMapsRelations', () => {
  const cases: [Relation | null, Side][] = [['war', 'enemy'], ['alliance', 'ally'], ['peace', 'neutral'], ['passage', 'neutral'], [null, 'neutral']];
  for (const [r, s] of cases) expect(sideOf(0, 1, r)).toBe(s);
  expect(sideOf(2, 2, null)).toBe('self');
  expect(sideOf(2, 2, 'war')).toBe('self');
});

const view4 = (rel: (Relation | null)[]) => ({ me: 0, nations: rel.map((relation) => ({ relation })) });

test('relationsModeUsesFourWashes', () => {
  const sides = nationSides(view4([null, 'war', 'alliance', 'peace', 'passage']));
  const owners = [0, 1, 2, 3, 4, 1, 0];
  const colors = ['#111', '#222', '#333', '#444', '#555'];
  const fills = provinceFills('relations', owners, colors, sides);
  const washes = Object.values(SIDE_COLOR);
  expect(new Set(washes).size).toBe(4);
  for (const f of fills) expect(washes).toContain(f);
  expect(new Set(fills).size).toBe(4);
  // the other modes keep the nation colours
  expect(provinceFills('nations', owners, colors, sides)[1]).toBe('#222');
  expect(provinceFills('goods', owners, colors, sides)[1]).toBe('#222');
});

test('sideUpdatesWhenRelationChanges', () => {
  const owners = [1, 1];
  const colors = ['#111', '#222'];
  const at = (r: Relation) => provinceFills('relations', owners, colors, nationSides(view4([null, r])))[0];
  expect(at('war')).toBe(SIDE_COLOR.enemy);
  expect(at('alliance')).toBe(SIDE_COLOR.ally);
  expect(nationSides(view4([null, 'war']))[1]).toBe('enemy');
  expect(nationSides(view4([null, 'alliance']))[1]).toBe('ally');
});

test('neutralIsLightGreyAndTheFourColoursDiffer', () => {
  expect(SIDE_COLOR.neutral).toMatch(/^#[c-e][0-9a-f][c-e][0-9a-f][c-e][0-9a-f]$/i);
});

test('goodsModeFadesNations', () => {
  expect(nationFillOpacity('nations')).toBe(1);
  expect(nationFillOpacity('relations')).toBe(1);
  expect(nationFillOpacity('goods')).toBeLessThan(0.6);
  expect(nationFillOpacity('goods')).toBeGreaterThan(0);
  expect(goodsPx('goods')).toBeGreaterThan(goodsPx('nations')); // goods icons grow in goods mode
});

const comp = (i: number, c: number, a: number, r: number): Record<UnitType, number> => ({ infantry: i, cavalry: c, artillery: a, armored: r });

test('leadTypePicksLargest', () => {
  expect(leadType(comp(2, 7, 1, 0), 10)).toBe('cavalry');
  expect(leadType(comp(0, 0, 0, 3), 3)).toBe('armored');
  // ties go to the first in UNIT_TYPES order
  expect(leadType(comp(2, 2, 2, 2), 8)).toBe('infantry');
  expect(leadType(comp(0, 3, 3, 0), 6)).toBe('cavalry');
});

test('leadTypeUnknownIsInfantry', () => {
  expect(leadType(undefined, 12)).toBe('infantry');
  expect(leadType(undefined, 0)).toBe('infantry');
});

function overlap(a: SlotBox, b: SlotBox): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

test('markSlotsNeverOverlap', () => {
  const all: Building[] = ['barracks', 'factory', 'fortress', 'railway'];
  const center: [number, number] = [120, 340];
  for (const armies of [1, 2, 3, 4]) {
    const slots = markSlots(center, all, true, armies);
    expect(slots.buildings.length).toBe(4);
    expect(slots.construction).toBeDefined();
    // every piece with its badge and eta tag, goods, four buildings, construction, and the name
    const boxes = [...pieceBoxes(center, armies), ...slotBoxes(slots), nameBox(center)];
    expect(boxes.length).toBe(armies + 6 + 1);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j]), `${armies} armies: boxes ${i} and ${j}`).toBe(false);
  }
});

test('markSlotsFewerBuildingsStillClear', () => {
  for (const armies of [1, 3])
    for (const n of [0, 1, 2, 3]) {
      const s = markSlots([0, 0], (['barracks', 'factory', 'fortress'] as Building[]).slice(0, n), n % 2 === 0, armies);
      expect(s.buildings.length).toBe(n);
      expect(s.construction !== undefined).toBe(n % 2 === 0);
      const others = [...pieceBoxes([0, 0], armies), nameBox([0, 0])];
      for (const b of slotBoxes(s)) for (const o of others) expect(overlap(b, o)).toBe(false);
    }
});

test('marksVisibleThresholds', () => {
  expect(marksVisible(3.4, 'nations').goods).toBe('sprite');
  expect(marksVisible(3.5, 'nations').goods).toBeNull();
  expect(marksVisible(26, 'nations').goods).toBeNull();
  // goods mode: sprites up to middle zoom, dots on the desktop and phone world views
  expect(marksVisible(5, 'goods').goods).toBe('sprite');
  expect(marksVisible(26, 'goods').goods).toBe('dot');
  expect(marksVisible(90, 'goods').goods).toBe('dot');
  expect(marksVisible(2.6, 'nations').buildings).toBe(true);
  expect(marksVisible(2.7, 'goods').buildings).toBe(false);
});
