import { applyOrder, viewFor, type GameState } from '../../src/sim';
import { dragPlan } from '../../src/game/map/dragMarch';
import { armyMarker } from '../../src/game/map/marks';
import { legPoint } from '../../src/game/map/roads';
import { tiny } from '../sim/helpers';

const drag = (g: GameState, at: [number, number], province: number | null) => {
  const v = viewFor(g, 0);
  return dragPlan(v, v.armies.find((a) => a.id === 0)!, at, 0.2, province, false);
};

test('letting go on a town, or on its land, marches there', () => {
  const g = tiny();
  expect(drag(g, [31, 1], 1)).toMatchObject({ order: { type: 'move', nation: 0, army: 0, to: 1 }, end: [30, 0] });
  expect(drag(g, [30, 12], 1).order).toEqual({ type: 'move', nation: 0, army: 0, to: 1 });
  expect(drag(g, [30, 12], 1).label).toMatch(/^P1 · /);
});

test('letting go on a road stops there; the point is where the army then stands', () => {
  const g = tiny(), on = legPoint([0, 0], [30, 0], 0.4, 'road');
  const plan = drag(g, on, 0);
  expect(plan.order).toEqual({ type: 'move', nation: 0, army: 0, to: 0, stop: { towards: 1, percent: 40 } });
  expect(plan.end[0]).toBeCloseTo(on[0], 5);
  applyOrder(g, plan.order!);
  g.armies[0].progressM = g.armies[0].stopM!;
  const v = viewFor(g, 0), m = armyMarker(v, v.armies[0], { selected: false, canOrder: true });
  expect([m.x, m.y]).toEqual([on[0], on[1]]);
  expect(m).toMatchObject({ movable: true });
  expect(m.eta).toBeUndefined();
  expect(m.marching).toBeUndefined();
  // and from there back to the town it left
  expect(drag(g, [0, 0], 0)).toMatchObject({ order: { to: 0 }, end: [0, 0] });
});

test('the sea, the town it stands in and closed land give no order', () => {
  const g = tiny();
  expect(drag(g, [30, 90], null).order).toBeNull();
  expect(drag(g, [0, 1], 0).order).toBeNull();
  g.relations = ['peace'];
  // a player's country during the peace at the start
  g.rules = { ...g.rules, peaceDays: 5 };
  g.nations[1].isHuman = true;
  expect(drag(g, [60, 0], 2)).toMatchObject({ order: null });
  expect(drag(g, [60, 0], 2).label).not.toBe('');
});

test('only own armies that can be ordered are movable', () => {
  const v = viewFor(tiny(), 0), mine = v.armies.find((a) => a.owner === 0)!;
  expect(armyMarker(v, mine, { selected: false, canOrder: false }).movable).toBeUndefined();
  expect(armyMarker(v, { ...mine, owner: 1 }, { selected: false, canOrder: true }).movable).toBeUndefined();
});
