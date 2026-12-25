import { viewFor } from '../../src/sim';
import { routeChoices, preferTracksChoice, shortAmount, shortChange, lowGoods } from '../../src/game/mobile/rules';
import { marchOrders } from '../../src/game/map/routeOrders';
import { applyOrder } from '../../src/sim';
import { armyRows } from '../../src/game/mobile/shell';
import { tiny } from '../sim/helpers';

// tiny(): provinces 0-1 are mine (nation 0), 2-3 are nation 1's, at war. Army 0 is mine at 0.
function withTrack(a: number, b: number) {
  const g = tiny();
  for (const [x, y] of [[a, b], [b, a]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
  return g;
}

test('routeChoicesOneWithoutTrack', () => {
  const v = viewFor(tiny(), 0);
  const c = routeChoices(v, v.armies.find((a) => a.id === 0)!, 1);
  expect(c.map((x) => x.route)).toEqual(['road']);
  expect(c[0].label).toBe('Main road');
  expect(c[0].hours).toBeGreaterThan(0);
});

test('routeChoicesTwoWithTrackTrackSlower', () => {
  const v = viewFor(withTrack(0, 1), 0);
  const c = routeChoices(v, v.armies.find((a) => a.id === 0)!, 1);
  expect(c.map((x) => x.label)).toEqual(['Main road', 'Track']);
  expect(c.map((x) => x.route)).toEqual(['road', 'track']);
  expect(c[1].hours).toBeGreaterThan(c[0].hours);
});

test('routeChoices: a track further on the way is not offered (only the first new step can take it)', () => {
  const v = viewFor(withTrack(1, 2), 0);
  expect(routeChoices(v, v.armies.find((a) => a.id === 0)!, 3).map((x) => x.route)).toEqual(['road']);
});

test('routeChoices never offers a change of the step being walked: a marching army chooses for the step after it', () => {
  const g = withTrack(0, 1);
  const a = g.armies.find((x) => x.id === 0)!;
  a.path = [1];
  a.progressM = 5000;
  const v = viewFor(g, 0);
  // the step 0->1 is under way; the next new step starts at 1, which has no track to 2
  expect(routeChoices(v, v.armies.find((x) => x.id === 0)!, 2).map((x) => x.route)).toEqual(['road']);
});

test('routeChoices is empty when the army cannot go there', () => {
  const v = viewFor(tiny(), 0);
  expect(routeChoices(v, v.armies.find((a) => a.id === 0)!, 0)).toEqual([]);
});

test('shortAmountFormats', () => {
  expect(shortAmount(0)).toBe('0');
  expect(shortAmount(950)).toBe('950');
  expect(shortAmount(8400)).toBe('8400');
  expect(shortAmount(12000)).toBe('12k');
  expect(shortAmount(1_200_000)).toBe('1.2M');
  expect(shortAmount(999_999)).toBe('1M');
  expect(shortAmount(-3)).toBe('0');
});

test('shortChange: a day up, down or level', () => {
  expect(shortChange(12)).toBe('+12');
  expect(shortChange(-1250)).toBe('−1.3k');
  expect(shortChange(4.2)).toBe('+4.2');
  expect(shortChange(0)).toBe('±0');
});

test('lowGoods: a good under one day of use, or run out, is low', () => {
  const v = viewFor(tiny(), 0);
  expect(lowGoods({ ...v, needs: { ...v.needs, food: 30 }, stock: { ...v.stock, food: 29 } }).has('food')).toBe(true);
  expect(lowGoods({ ...v, needs: { ...v.needs, food: 30 }, stock: { ...v.stock, food: 30 } }).has('food')).toBe(false);
  expect(lowGoods({ ...v, stock: { ...v.stock, oil: 0 } }).has('oil')).toBe(true);
  expect(lowGoods({ ...v, needs: { ...v.needs, iron: 0 }, stock: { ...v.stock, iron: 5 } }).has('iron')).toBe(false);
  expect(lowGoods({ ...v, needs: { ...v.needs, iron: 6 }, stock: { ...v.stock, iron: 5 } }).has('iron')).toBe(true);
});

test('armyRows gives goal and time left to a marching army, nothing to a standing one', () => {
  const g = tiny();
  const rows0 = armyRows(viewFor(g, 0));
  expect(rows0[0].goal).toBeUndefined();
  expect(rows0[0].eta).toBeUndefined();
  g.armies.find((x) => x.id === 0)!.path = [1, 2];
  const [r] = armyRows(viewFor(g, 0));
  expect(r.goal).toBe('P2');
  expect(r.eta).toMatch(/^(\d+ h )?\d+ (h|min)$/);
});

import { clockRoom, STORES_ROW_W, TOP_BAR_WIDE_FROM } from '../../src/game/mobile/MobileTopBar';

test('match clock keeps room beside the stores at 600, 667 and 767 px', () => {
  for (const w of [TOP_BAR_WIDE_FROM, 667, 767]) {
    // stores keep their full width, the clock (two lines of text) gets the rest and needs about 90 px
    expect(STORES_ROW_W).toBeGreaterThanOrEqual(330);
    expect(clockRoom(w)).toBeGreaterThanOrEqual(90);
  }
});

// ---- Prefer tracks: the whole path by track wherever one exists ----

test('preferTracksChoice: nothing to offer when no new step has a track', () => {
  const v = viewFor(tiny(), 0);
  expect(preferTracksChoice(v, v.armies.find((a) => a.id === 0)!, 3)).toBeNull();
});

test('preferTracksChoice: a track on a later step is offered, and the march by it takes longer than by road', () => {
  const v = viewFor(withTrack(1, 2), 0);
  const a = v.armies.find((x) => x.id === 0)!;
  const c = preferTracksChoice(v, a, 3)!;
  expect(c).not.toBeNull();
  expect(c.hours).toBeGreaterThan(routeChoices(v, a, 3)[0].hours);
});

test('preferTracksChoice never offers a change of the step being walked', () => {
  const g = withTrack(0, 1);
  const a = g.armies.find((x) => x.id === 0)!;
  a.path = [1];
  a.progressM = 5000;
  const v = viewFor(g, 0);
  // the track 0-1 is the step under way; nothing after it has one
  expect(preferTracksChoice(v, v.armies.find((x) => x.id === 0)!, 3)).toBeNull();
});

test('marchOrders: the move asks for tracks only when preferred', () => {
  const army = { id: 0, at: 0, path: [] as number[] };
  expect(marchOrders(0, army, 3, false)).toEqual([{ type: 'move', nation: 0, army: 0, to: 3 }]);
  expect(marchOrders(0, army, 3, true)).toEqual([{ type: 'move', nation: 0, army: 0, to: 3, tracks: true }]);
});

test('marchOrders with tracks: the sim takes the track on every step that has one, and keeps the step under way', () => {
  const g = withTrack(1, 2);
  g.provinces[3].neighbors.find((e) => e.to === 2)!.track = true;
  g.provinces[2].neighbors.find((e) => e.to === 3)!.track = true;
  const army = g.armies.find((a) => a.id === 0)!;
  const [move] = marchOrders(0, army, 3, true);
  expect(applyOrder(g, move).ok).toBe(true);
  expect(army.routes).toEqual(['road', 'track', 'track']);
  // a march under way: the step it is on keeps its way, the rest follows the preference
  army.path = [1, 2, 3];
  army.progressM = 5000;
  army.routes = ['road', 'road', 'road'];
  expect(applyOrder(g, marchOrders(0, army, 3, true)[0]).ok).toBe(true);
  expect(army.routes?.[0]).toBe('road');
});
