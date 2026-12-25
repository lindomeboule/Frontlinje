import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { decideOrders } from '../../src/ai/simpleAi';
import { deserialize, serialize } from '../../src/app/save';
import { describeEvent } from '../../src/game/text';
import { BooksReport, SpiesAbroad, SpiesHome } from '../../src/game/ui/Spies';
import { compactView } from '../../src/match/compact';
import { makeNewspaper } from '../../src/match/newspaper';
import { applyOrder, dailyPay, guardsOf, SPIES_FROM_DAY, SPIES_MOST, SPY_COST, SPY_PAY, spyRisk, step, STEPS_PER_DAY, viewFor, type GameState, type Order, type SpyMission } from '../../src/sim';
import { SPY_TRAVEL_STEPS } from '../../src/sim/balance';
import { MSG } from '../../src/sim/messages';
import { dailySpies } from '../../src/sim/spies';
import { eventVisibleTo } from '../../src/sim/view';
import { tiny } from './helpers';

const DAY_FOUR = SPIES_FROM_DAY * STEPS_PER_DAY;
function game(tick = DAY_FOUR): GameState {
  const g = tiny();
  g.tick = tick;
  g.nations[0].stock.money = 20000;
  return g;
}
const send = (mission: SpyMission = 'watch', target = 1, spy?: number): Order => ({ type: 'spy', nation: 0, target, mission, ...(spy === undefined ? {} : { spy }) });
const reason = (g: GameState, o: Order) => { const r = applyOrder(g, o); return r.ok ? '' : r.reason; };
/** a spy of nation 0 that is already at work in nation 1 */
const working = (g: GameState, mission: SpyMission) => { applyOrder(g, send(mission)); g.nations[0].spies!.at(-1)!.ready = g.tick; };
const guard = (g: GameState, n: number) => (g.nations[1].spies = Array.from({ length: n }, (_, i) => ({ id: i + 1, at: 1, mission: 'watch' as const, ready: 0 })));

describe('hiring and sending', () => {
  test('costs money, takes half a day, is paid every day, and is kept in a save', () => {
    const g = game(), pay = dailyPay(g)[0];
    expect(reason(g, send())).toBe('');
    expect(g.nations[0].stock.money).toBe(20000 - SPY_COST);
    expect(g.nations[0].spies).toEqual([{ id: 1, at: 1, mission: 'watch', ready: g.tick + SPY_TRAVEL_STEPS }]);
    expect(dailyPay(g)[0] - pay).toBe(SPY_PAY);
    expect(deserialize(serialize(g))).toEqual(g);
  });
  test('refusals', () => {
    expect(reason(game(DAY_FOUR - 1), send())).toBe(MSG.spiesFromDay(4));
    expect(reason(game(0), send('watch', 0))).toBe(''); // a guard at home, from the first day
    const g = game();
    expect(reason(g, send('dance' as never))).toBe(MSG.invalidOrder);
    expect(reason(g, send('watch', 9))).toBe(MSG.unknownNation);
    expect(reason(g, send('watch', 1, 5))).toBe(MSG.noSuchSpy);
    for (let i = 0; i < SPIES_MOST; i++) expect(reason(g, send())).toBe('');
    expect(reason(g, send())).toBe(MSG.tooManySpies(3));
    expect(reason(g, { type: 'dismissSpy', nation: 0, spy: 2 })).toBe('');
    expect(reason(g, { type: 'dismissSpy', nation: 0, spy: 2 })).toBe(MSG.noSuchSpy);
    g.nations[0].stock.money = SPY_COST - 1;
    expect(reason(g, send())).toBe(MSG.cantAfford);
    g.relations = ['alliance'];
    expect(reason(g, send('sabotage', 1, 1))).toBe(MSG.missionNeedsWar);
    expect(reason(g, send('books', 1, 1))).toBe('');
  });
  test('another mission in the same country starts at once, another country is a journey', () => {
    const g = game();
    working(g, 'watch');
    applyOrder(g, send('books', 1, 1));
    expect(g.nations[0].spies![0]).toMatchObject({ mission: 'books', ready: g.tick });
    applyOrder(g, send('watch', 0, 1));
    expect(g.nations[0].spies![0]).toMatchObject({ at: 0, ready: g.tick + SPY_TRAVEL_STEPS });
    expect(guardsOf(g, 0)).toBe(0);
    g.tick += SPY_TRAVEL_STEPS;
    expect(guardsOf(g, 0)).toBe(1);
  });
});

describe('what they find out', () => {
  test('watching shows every army and what it is made of, once the spy is there', () => {
    const g = game();
    const far = () => viewFor(g, 0).armies.find((a) => a.id === 1);
    expect(far()).toBeUndefined();
    applyOrder(g, send());
    expect(far()).toBeUndefined();
    g.nations[0].spies![0].ready = g.tick;
    expect(far()).toMatchObject({ units: 5, composition: { infantry: 5 } });
    expect(viewFor(g, 0).provinces[3].visible).toBe(false);
  });
  test('the books show stores, income, heroes and works, as the country itself sees them', () => {
    const g = game();
    g.provinces[3].construction = { building: 'factory', done: g.tick + 50 };
    g.provinces[2].recruiting = { unit: 'cavalry', done: g.tick + 9 };
    g.nations[1].heroes = [{ hero: 'finch', province: 3, ready: 0 }];
    expect(viewFor(g, 0).books).toEqual([]);
    working(g, 'books');
    const [b] = viewFor(g, 0).books, own = viewFor(g, 1);
    expect(b).toEqual({ nation: 1, stock: own.stock, income: own.income, heroes: g.nations[1].heroes, works: [{ province: 2, unit: 'cavalry', done: g.tick + 9 }, { province: 3, building: 'factory', done: g.tick + 50 }] });
    expect(viewFor(g, 0).armies.some((a) => a.id === 1)).toBe(false);
    const html = renderToStaticMarkup(h(BooksReport, { view: viewFor(g, 0), nation: 1 }));
    for (const s of ['factory', 'cavalry', 'Mayor Finch in P3', '10,000']) expect(html).toContain(s);
  });
  test('the other country knows nothing of it', () => {
    const g = game();
    working(g, 'books');
    const theirs = JSON.stringify(compactView(viewFor(g, 1)));
    expect(JSON.parse(theirs).spies).toEqual([]);
    expect(theirs).not.toContain('"mission"');
  });
});

describe('the end of the day', () => {
  /** what happens in many such days, each from the same start */
  const days = (mission: SpyMission, guards: number, prep: (g: GameState) => void = () => undefined, n = 400) => {
    const out = { caught: 0, wrecked: 0, morale: 0 };
    for (let seed = 1; seed <= n; seed++) {
      const g = game();
      g.rng = seed * 7919;
      g.provinces[3].buildings = ['barracks', 'factory'];
      prep(g);
      working(g, mission);
      if (guards) guard(g, guards);
      const before = g.provinces[2].morale + g.provinces[3].morale;
      dailySpies(g);
      if (!g.nations[0].spies) out.caught++;
      if (g.provinces[3].buildings.length < 2) out.wrecked++;
      if (g.provinces[2].morale + g.provinces[3].morale < before) out.morale++;
    }
    return { caught: (100 * out.caught) / n, wrecked: (100 * out.wrecked) / n, morale: (100 * out.morale) / n };
  };
  test('the risk is that of the mission, and more with guards', () => {
    expect([spyRisk('watch', 0), spyRisk('watch', 2), spyRisk('sabotage', 0), spyRisk('unrest', 1), spyRisk('sabotage', 9)]).toEqual([10, 40, 25, 35, 95]);
    expect(Math.abs(days('watch', 0).caught - 10)).toBeLessThan(5);
    expect(Math.abs(days('watch', 2).caught - 40)).toBeLessThan(7);
  });
  test('sabotage takes a building half the days it is not caught, unrest takes morale', () => {
    const s = days('sabotage', 0), u = days('unrest', 0);
    expect(Math.abs(s.wrecked - 37)).toBeLessThan(8);
    expect(s.morale).toBe(0);
    expect(Math.abs(u.morale - 80)).toBeLessThan(6);
    expect(u.wrecked).toBe(0);
  });
  test('with peace the harm stops, but the spy stays and watches', () => {
    const g = game();
    working(g, 'sabotage');
    g.relations = ['peace'];
    g.provinces[3].buildings = ['barracks'];
    for (let i = 0; i < 40 && g.nations[0].spies; i++) dailySpies(g);
    expect(g.provinces[3].buildings).toEqual(['barracks']);
    expect(g.events.some((e) => e.type === 'spy' && e.mission === 'sabotage')).toBe(false);
  });
  const caught = () => {
    const g = game();
    working(g, 'books');
    guard(g, 3);
    for (let i = 0; i < 50 && g.nations[0].spies; i++) dailySpies(g);
    return g;
  };
  test('a caught spy is gone, both are told, others only read of it, and it is not forgiven at once', () => {
    const g = caught(), e = g.events.find((x) => x.type === 'spy')!;
    expect(e).toMatchObject({ nation: 0, target: 1, what: 'caught', mission: 'books' });
    expect(g.opinion[1][0]).toBe(-20);
    expect(describeEvent(viewFor(g, 0), e)).toMatch(/was caught/);
    expect(describeEvent(viewFor(g, 1), e)).toMatch(/caught a spy from .*read the books/);
    expect(deserialize(serialize(g)).events).toEqual(g.events);
    const news = makeNewspaper(g, g.events, []).news.join();
    expect(news).toContain('A foreign spy has been caught in Ett');
    expect(news).not.toContain('Noll');
  });
  test('the victim of sabotage learns what happened but not who did it', () => {
    const g = game();
    g.provinces[3].buildings = ['barracks', 'factory', 'trade'];
    working(g, 'sabotage');
    for (let i = 0; i < 50 && !g.events.some((e) => e.type === 'plot'); i++) {
      if (!g.nations[0].spies) working(g, 'sabotage');
      dailySpies(g);
    }
    const done = g.events.find((e) => e.type === 'spy' && e.what === 'done')!, plot = g.events.find((e) => e.type === 'plot')!;
    expect([eventVisibleTo(g, 0, done), eventVisibleTo(g, 1, done)]).toEqual([true, false]);
    expect([eventVisibleTo(g, 0, plot), eventVisibleTo(g, 1, plot)]).toEqual([false, true]);
    expect(describeEvent(viewFor(g, 1), plot)).toMatch(/^Sabotage! Someone damaged the /);
    expect(JSON.stringify(plot)).not.toContain('"target"');
  });
  test('it happens once a day in the running game', () => {
    const g = game(DAY_FOUR + STEPS_PER_DAY - 1);
    guard(g, 3);
    g.nations[0].spies = [1, 2, 3].map((id) => ({ id, at: 1, mission: 'watch', ready: 0 }));
    step(g);
    expect(g.nations[0].spies?.length ?? 0).toBeLessThan(3);
  });
});

test('the computer keeps one spy: a guard, or with an enemy', () => {
  const g = game();
  g.nations[1].stock.money = 50000;
  const order = decideOrders(viewFor(g, 1)).find((o) => o.type === 'spy')!;
  expect(order).toEqual({ type: 'spy', nation: 1, target: 0, mission: 'watch' });
  expect(applyOrder(g, order)).toEqual({ ok: true });
  expect(decideOrders(viewFor(g, 1)).some((o) => o.type === 'spy')).toBe(false);
  expect(decideOrders(viewFor(g, 0)).find((o) => o.type === 'spy')).toEqual({ type: 'spy', nation: 0, target: 0, mission: 'watch' });
});

test('the panel: sending, what is under way, and the guards at home', () => {
  const g = game();
  const abroad = () => renderToStaticMarkup(h(SpiesAbroad, { view: viewFor(g, 0), nation: 1, order: () => undefined }));
  const home = () => renderToStaticMarkup(h(SpiesHome, { view: viewFor(g, 0), order: () => undefined }));
  expect(abroad()).toContain(`Send a spy · ${SPY_COST} money`);
  applyOrder(g, send());
  expect(abroad()).toContain('There in 2 h');
  expect(home()).toContain('Spies · 1 of 3');
  expect(home()).toContain('Hire a guard');
  applyOrder(g, send('watch', 0));
  expect(home()).toContain('1 on guard at home');
  g.relations = ['peace'];
  expect(abroad()).toContain('(only in war)');
  g.tick = 0;
  expect(renderToStaticMarkup(h(SpiesAbroad, { view: { ...viewFor(g, 0), spies: [] }, nation: 1, order: () => undefined }))).toContain('from day 4');
});
