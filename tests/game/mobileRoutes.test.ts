import { viewFor } from '../../src/sim';
import { routeChoices, shortAmount, lowGoods } from '../../src/game/mobile/rules';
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
  expect(shortAmount(8400)).toBe('8.4k');
  expect(shortAmount(12000)).toBe('12k');
  expect(shortAmount(1_200_000)).toBe('1.2M');
  expect(shortAmount(999_999)).toBe('1M');
  expect(shortAmount(-3)).toBe('0');
});

test('lowGoods: food under one day of upkeep is low, the others only when empty', () => {
  const v = viewFor(tiny(), 0);
  expect(lowGoods({ ...v, upkeep: 30, stock: { ...v.stock, food: 29 } }).has('food')).toBe(true);
  expect(lowGoods({ ...v, upkeep: 30, stock: { ...v.stock, food: 30 } }).has('food')).toBe(false);
  expect(lowGoods({ ...v, stock: { ...v.stock, oil: 0 } }).has('oil')).toBe(true);
  expect(lowGoods({ ...v, stock: { ...v.stock, iron: 5 } }).has('iron')).toBe(false);
});

test('armyRows gives goal and time left to a marching army, nothing to a standing one', () => {
  const g = tiny();
  const rows0 = armyRows(viewFor(g, 0));
  expect(rows0[0].goal).toBeUndefined();
  expect(rows0[0].eta).toBeUndefined();
  g.armies.find((x) => x.id === 0)!.path = [1, 2];
  const [r] = armyRows(viewFor(g, 0));
  expect(r.goal).toBe('P2');
  expect(r.eta).toMatch(/^(under 1 h|\d+ h)$/);
});

import { clockRoom, STORES_ROW_W, TOP_BAR_WIDE_FROM } from '../../src/game/mobile/MobileTopBar';

test('match clock keeps room beside the stores at 600, 667 and 767 px', () => {
  for (const w of [TOP_BAR_WIDE_FROM, 667, 767]) {
    // stores keep their full width, the clock (two lines of text) gets the rest and needs about 90 px
    expect(STORES_ROW_W).toBeGreaterThanOrEqual(330);
    expect(clockRoom(w)).toBeGreaterThanOrEqual(90);
  }
});
