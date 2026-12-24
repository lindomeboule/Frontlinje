import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { dropPlace, hoursToSave, movedTo, planRows } from '../../src/game/plan';
import { idleProvinces } from '../../src/game/toDo';
import { plannable, Production } from '../../src/game/ui/Production';
import { applyOrder, step, viewFor, type GameState } from '../../src/sim';
import { tiny } from '../sim/helpers';

function game(stock: number): GameState {
  const g = tiny();
  for (const k of ['food', 'wood', 'iron', 'coal', 'oil', 'money'] as const) g.nations[0].stock[k] = stock;
  return g;
}

test('dropPlace: a line lands past those whose middle it has crossed', () => {
  const tops = [0, 50, 100, 170], heights = [50, 50, 70, 50];
  expect(dropPlace(tops, heights, 0, 0)).toBe(0);
  expect(dropPlace(tops, heights, 0, 45)).toBe(0);
  expect(dropPlace(tops, heights, 0, 55)).toBe(1);
  expect(dropPlace(tops, heights, 0, 900)).toBe(3);
  expect(dropPlace(tops, heights, 3, -65)).toBe(2);
  expect(dropPlace(tops, heights, 3, -900)).toBe(0);
  expect(movedTo(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
});

test('the lines say what they wait for, and a second level is told as one', () => {
  const g = game(5000);
  for (const building of ['trade', 'trade'] as const) expect(applyOrder(g, { type: 'plan', nation: 0, province: 0, building }).ok).toBe(true);
  let rows = planRows(viewFor(g, 0));
  expect(rows.map((r) => [r.name, r.note])).toEqual([['Trading house', 'Starts next'], ['Trading house, level 2', 'After what is before it there']]);
  step(g);
  rows = planRows(viewFor(g, 0));
  expect(rows.map((r) => r.name)).toEqual(['Trading house, level 2']);
  expect(rows[0].note).toMatch(/^Its turn comes in /);
});

test('what is lacking is named, and a province with something on the list is no longer idle', () => {
  const g = game(0);
  expect(idleProvinces(viewFor(g, 0)).map((p) => p.id)).toContain(0);
  applyOrder(g, { type: 'plan', nation: 0, province: 0, building: 'trade' });
  const v = viewFor(g, 0);
  expect(planRows(v)[0]).toMatchObject({ lacks: true });
  expect(planRows(v)[0].note).toMatch(/^Needs .* money/);
  expect(idleProvinces(v).map((p) => p.id)).not.toContain(0);
});

test('hoursToSave: whole days to the end of the last one, or never', () => {
  const stock = { food: 0, wood: 10, iron: 0, coal: 0, oil: 0, money: 20 }, needs = { food: 0, wood: 0, iron: 5, coal: 0, oil: 0 };
  const v = { income: stock, needs, tick: 72 };
  expect(hoursToSave(v, { wood: 5 })).toBe(12);
  expect(hoursToSave(v, { wood: 25, money: 10 })).toBe(60);
  expect(hoursToSave(v, { iron: 1 })).toBeNull();
});

test('the list offers only what may wait, and every line can be moved and struck', () => {
  const g = game(5000), v = viewFor(g, 0);
  expect(plannable(v, v.provinces[0]).units).toEqual([]);
  applyOrder(g, { type: 'plan', nation: 0, province: 0, building: 'trade' });
  applyOrder(g, { type: 'plan', nation: 0, province: 1, building: 'barracks' });
  const html = renderToStaticMarkup(h(Production, { view: viewFor(g, 0), order: () => undefined, onProvince: () => undefined }));
  expect(html).toContain('Move Trading house');
  expect(html).toContain('To the top: Barracks');
  expect(html).toContain('Take off the list: Barracks');
  applyOrder(g, { type: 'plan', nation: 0, province: 0, building: 'barracks' });
  const full = viewFor(g, 0);
  expect(plannable(full, full.provinces[0]).buildings).toEqual([]);
});
