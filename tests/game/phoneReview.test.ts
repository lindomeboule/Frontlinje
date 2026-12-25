import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameLoop } from '../../src/app/loop';
import { ViewThrottle } from '../../src/game/refresh';
import { readyCount } from '../../src/game/toDo';
import { needsYes } from '../../src/game/ui/CountryPanel';
import { Provinces } from '../../src/game/ui/ToDo';
import { countryInfo } from '../../src/game/countryInfo';
import { ScoreBody } from '../../src/game/ui/ScorePanel';
import { SCORE_RULES } from '../../src/sim/balance';
import { createWorldGame, step, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { WORLD } from '../../src/world/world';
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
  for (const k of Object.keys(g.nations[0].stock) as (keyof typeof g.nations[0]['stock'])[]) g.nations[0].stock[k] = 90000;
  expect(readyCount(viewFor(g, 0))).toBe(2);
  g.nations[0].stock.money = 1000; // enough for one of them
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

test('another country knows what the player has to trade with, and its own books stay closed', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: 0 }), v = viewFor(g, 0);
  const there = v.provinces.find((p) => p.owner !== 0 && !p.out)!, here = v.provinces.find((p) => p.owner === 0)!;
  expect(countryInfo(v, there.id, true, () => {})).toMatchObject({ purse: v.stock, own: null });
  expect(countryInfo(v, here.id, true, () => {})!.purse).toBeUndefined();
});

test('before the first points the scoreboard tells how to win, and shows no list of noughts', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: 0, rules: SCORE_RULES }), html = () => renderToStaticMarkup(h(ScoreBody, { view: viewFor(g, 0) }));
  expect(html()).toContain('How you win');
  expect(html()).not.toContain('Nations');
  for (let i = 0; i <= STEPS_PER_DAY; i++) step(g);
  expect(html()).toContain('Nations');
  expect(html()).not.toContain('How you win');
});
