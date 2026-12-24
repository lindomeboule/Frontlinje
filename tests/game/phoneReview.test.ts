import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameLoop } from '../../src/app/loop';
import { ViewThrottle } from '../../src/game/refresh';
import { readyCount } from '../../src/game/toDo';
import { needsYes } from '../../src/game/ui/CountryPanel';
import { Provinces } from '../../src/game/ui/ToDo';
import { viewFor } from '../../src/sim';
import { tiny } from '../sim/helpers';

test('in peace the list of provinces says nothing of wars, not even a nought', () => {
  const g = tiny(), html = () => renderToStaticMarkup(h(Provinces, { view: viewFor(g, 0), order: () => {}, onProvince: () => {} } as never));
  expect(html()).toContain('for your wars');
  g.relations = ['peace'];
  expect(html()).not.toContain('for your wars');
  expect(html()).not.toMatch(/<\/p>0/);
});

test('a war and a broken treaty are asked about once more, the rest is not', () => {
  expect((['declareWar', 'cancelTreaty', 'peace', 'trade', 'alliance', 'passage', 'pact'] as const).map(needsYes)).toEqual([true, true, false, false, false, false, false]);
});

test('the badge counts what the stores can pay for together', () => {
  const g = tiny();
  for (const k of Object.keys(g.nations[0].stock) as (keyof typeof g.nations[0]['stock'])[]) g.nations[0].stock[k] = 9000;
  expect(readyCount(viewFor(g, 0))).toBe(2);
  g.nations[0].stock.money = 100; // enough for one of them
  expect(readyCount(viewFor(g, 0))).toBe(1);
  g.nations[0].stock.money = 0;
  expect(readyCount(viewFor(g, 0))).toBe(0);
});

test('on a slow machine the loop stops when its time is spent, and does not pile up what it missed', () => {
  const g = tiny(), loop = new GameLoop(g);
  loop.speed = 3600;
  let now = 0;
  expect(loop.advance(1000, 12, () => (now += 10))).toBe(2); // 6 steps were due
  expect(loop.advance(1, 12, () => (now += 10))).toBe(0);
  expect(loop.advance(1000)).toBe(6);
});

test('a redraw that took long is followed by a rest', () => {
  const t = new ViewThrottle(150);
  expect(t.due(1000, 1, false)).toBe(true);
  t.took(300);
  expect(t.due(1500, 1, false)).toBe(false);
  expect(t.due(1500, 0, true)).toBe(true); // an order is seen at once
  t.took(20);
  expect(t.due(1700, 1, false)).toBe(true);
});
