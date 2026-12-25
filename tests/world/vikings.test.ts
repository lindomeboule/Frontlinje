import { existsSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { decideOrders } from '../../src/ai/simpleAi';
import { fileOf, SPRITE_NAMES } from '../../src/game/art/sprites';
import { Flag } from '../../src/game/art/flags';
import { setEra } from '../../src/game/era';
import { cityOf } from '../../src/game/glmap/layout';
import { calendarDate } from '../../src/game/text';
import { plannable } from '../../src/game/ui/Production';
import { BUILDING_NAME, STOCK_NAME, strengthText, UNIT_NAME } from '../../src/game/words';
import { missionText } from '../../src/match/cards';
import { applyOrder, createWorldGame, step, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { MATCH_RULES } from '../../src/sim/balance';
import { MSG } from '../../src/sim/messages';
import { BANNERS } from '../../src/world/banners';
import { VIKING_WORLD } from '../../src/world/eras';
import { BANNER_FROM, eraOf, layoutOf, worldOf } from '../../src/world/scenarios';
import { seatOf } from '../../src/world/seats';
import { WORLD } from '../../src/world/world';

const id = (name: string) => layoutOf('vikings878').names.indexOf(name);
const game = (human: string | null = 'Denmark') => createWorldGame(worldOf('vikings878'), { seed: 3, human: human === null ? null : id(human), map: 'vikings878', rules: { ...MATCH_RULES, cards: true } });
afterEach(() => setEra('modern'));

test('the land has its old names, no two alike, and the rest of the world keeps its own', () => {
  expect(eraOf('vikings878')).toBe('viking');
  expect(eraOf('europe1939')).toBe('modern');
  expect(new Set(VIKING_WORLD.provinces.map((p) => p.name)).size).toBe(WORLD.provinces.length);
  expect(VIKING_WORLD.provinces.some((p) => p.name === 'Jorvik')).toBe(true);
  expect(WORLD.provinces.some((p) => p.name === 'Jorvik')).toBe(false);
  const g = game();
  expect(cityOf(VIKING_WORLD, g.nations[id('Denmark')].capital)).toBe('Lejre');
  expect(calendarDate(0, 'vikings878')).toBe('1 April 878');
});

test('the three of the north can all have a player', () => {
  const taken = new Set<number>();
  for (const n of ['Denmark', 'Norway', 'Svitjod']) {
    expect(seatOf(id(n), taken, 'vikings878')).toBe('free');
    taken.add(id(n));
  }
  expect(seatOf(id('Wessex'), taken, 'vikings878')).toBe('computer');
});

test('every country has a banner of its own', () => {
  const l = layoutOf('vikings878'), flags = l.nations.map((n) => l.flags[n]);
  expect(flags.every((f) => f >= BANNER_FROM && f < BANNER_FROM + BANNERS.length)).toBe(true);
  expect(new Set(flags).size).toBe(flags.length);
  expect(new Set(BANNERS.map((b) => JSON.stringify(b))).size).toBe(BANNERS.length);
  expect(renderToStaticMarkup(h(Flag, { nation: flags[0], width: 30 }))).toContain('<svg');
});

test('what there was not in those days cannot be had, by order, list or suggestion', () => {
  const g = game(), n = id('Denmark'), at = g.nations[n].capital, p = g.provinces[at];
  for (const k of ['food', 'wood', 'iron', 'coal', 'oil', 'money'] as const) g.nations[n].stock[k] = 9000;
  p.buildings = ['barracks', 'factory', 'harbour'];
  p.levels = { barracks: 4, factory: 4, harbour: 4 };
  const why = (o: Parameters<typeof applyOrder>[1]) => { const r = applyOrder(g, o); return r.ok ? '' : r.reason; };
  for (const unit of ['drone', 'train', 'submarine'] as const) {
    expect(why({ type: 'recruit', nation: n, province: at, unit })).toBe(MSG.notThen);
    expect(why({ type: 'plan', nation: n, province: at, unit })).toBe(MSG.notThen);
  }
  expect(why({ type: 'build', nation: n, province: at, building: 'airfield' })).toBe(MSG.notThen);
  expect(why({ type: 'plan', nation: n, province: at, building: 'airdefence' })).toBe(MSG.notThen);
  expect(why({ type: 'hero', nation: n, hero: 'falk', province: at })).toBe(MSG.notThen);
  const v = viewFor(g, n), can = plannable(v, v.provinces[at]);
  expect(can.units).toEqual(expect.arrayContaining(['infantry', 'storm', 'tank', 'destroyer', 'battleship']));
  expect(can.units.some((u) => ['drone', 'train', 'submarine', 'scout'].includes(u))).toBe(false);
  expect(can.buildings.some((b) => ['airfield', 'airdefence'].includes(b.b))).toBe(false);
  expect(why({ type: 'recruit', nation: n, province: at, unit: 'tank' })).toBe('');
});

test('the computer asks for nothing that is refused as not of the time, and has no heroes', () => {
  const g = game(null);
  for (let i = 0; i < STEPS_PER_DAY * 12; i++) {
    if (i % 36 === 0) for (const n of g.nations) if (n.alive) for (const o of decideOrders(viewFor(g, n.id, true))) { const r = applyOrder(g, o); if (!r.ok) expect(r.reason).not.toBe(MSG.notThen); }
    step(g);
  }
  expect(g.nations.every((n) => !n.heroes?.length && n.heroSlots === undefined)).toBe(true);
}, 60000);

test('words and pictures are those of the time, and every picture is there', () => {
  expect([UNIT_NAME.storm, BUILDING_NAME.barracks, STOCK_NAME.oil, fileOf('soldier')]).toEqual(['stormtrooper', 'barracks', 'oil', 'soldier']);
  setEra('viking');
  expect([UNIT_NAME.storm, BUILDING_NAME.barracks, STOCK_NAME.oil, STOCK_NAME.food]).toEqual(['berserker', 'longhouse', 'furs', 'food']);
  expect(strengthText('destroyer')).not.toMatch(/submarine/);
  for (const n of SPRITE_NAMES) for (const size of [128, 256]) expect(existsSync(`public/art/${size}/${fileOf(n)}.png`), n).toBe(true);
  expect(['farm', 'sawmill', 'mine', 'oilwell', 'mine_build'].map((n) => fileOf(n as never))).toEqual(['v_works', 'v_works', 'v_works', 'v_works', 'v_build']);
  expect(missionText({ kind: 'build', building: 'fortress', count: 5 }, () => '', 'viking')).toBe('Have 5 ring forts');
});
