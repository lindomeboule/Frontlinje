import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { startServer } from '../../server/app';
import { openDb } from '../../server/db';
import { History, type Ending } from '../../server/history';
import { countryInfo } from '../../src/game/countryInfo';
import { Curves, ticks } from '../../src/game/lobby/Curves';
import { GameRow, resultText } from '../../src/game/lobby/FinishedGames';
import { OldReports } from '../../src/game/ui/Spies';
import { SCORE_RULES, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { createWorldGame } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';
import { tiny } from '../sim/helpers';

const make = () => {
  const db = openDb(':memory:');
  return { db, history: new History(db.raw, (a, c) => (a === 1 && c === 'G' ? 150 : 0)) };
};
const ending = (account: number | null, nation: number, points: number, more: Partial<Ending> = {}): Ending => ({ account, nation, points, alive: true, won: false, ...more });
const GAME = { code: 'G', name: 'League', map: 'world' as const, days: 3, ended: 5000 };

describe('what is kept of a game', () => {
  test('the days of the players, and the result for each account, once', () => {
    const { history } = make(), g = tiny();
    for (let day = 1; day <= 3; day++) {
      g.scores = [100 * day, 50 * day].map((total) => ({ land: 0, building: 0, army: 0, morale: 0, economy: 0, total }));
      if (day === 3) g.provinces[2].owner = 0, (g.provinces[0].planes = { scout: 6 });
      history.recordDay('G', day, g, [0, 1]);
    }
    const all = [ending(1, 0, 300, { won: true }), ending(2, 1, 150)];
    history.finish(GAME, all);
    history.finish({ ...GAME, ended: 9999 }, all);
    expect(history.games(1)).toEqual([{ code: 'G', name: 'League', map: 'world', nation: 0, days: 3, ended: 5000, place: 1, players: 2, points: 300, won: true, alive: true, medals: 150 }]);
    expect(history.games(2)[0]).toMatchObject({ place: 2, won: false, medals: 0 });
    expect(history.curves(2, 'G')).toEqual([
      { nation: 1, from: 1, points: [50, 100, 150], provinces: [2, 2, 1], units: [5, 5, 5] },
      { nation: 0, from: 1, points: [100, 200, 300], provinces: [2, 2, 3], units: [5, 5, 6] },
    ]);
    expect(history.curves(3, 'G')).toBeNull();
  });

  test('winners come first, the eliminated last, and only the best others are drawn', () => {
    const { history } = make(), g = tiny();
    g.scores = [];
    history.recordDay('G', 1, g, [0, 1, 2, 3, 4, 5]);
    history.finish(GAME, [ending(1, 0, 10, { won: true }), ending(2, 1, 900), ending(3, 2, 950, { alive: false }), ending(null, 3, 500), ending(5, 4, 400), ending(6, 5, 300)]);
    expect([1, 2, 5, 6, 3].map((a) => history.games(a)[0].place)).toEqual([1, 2, 4, 5, 6]);
    expect(history.curves(3, 'G')!.map((c) => c.nation)).toEqual([2, 0, 1, 3]);
  });

  test('the days go with the game, the result with the account', () => {
    const { db, history } = make();
    history.recordDay('G', 1, tiny(), [0, 1]);
    history.finish(GAME, [ending(1, 0, 1), ending(2, 1, 2)]);
    history.dropGame('G');
    expect(db.raw.prepare('SELECT * FROM country_days').all()).toEqual([]);
    expect(history.curves(1, 'G')).toHaveLength(2);
    history.forget(1);
    expect(history.games(1)).toEqual([]);
    expect(history.curves(2, 'G')).toHaveLength(2);
    history.forget(2);
    expect(db.raw.prepare('SELECT * FROM result_curves').all()).toEqual([]);
  });

  test('reports hold what the spies saw that day and nothing else', () => {
    const { history } = make(), g = tiny();
    history.saveReports('G', 7, 4, g, 0);
    expect(history.reports(7)).toEqual([]);
    g.nations[0].spies = [{ id: 1, at: 1, mission: 'watch', ready: 0 }];
    history.saveReports('G', 7, 5, g, 0);
    g.nations[0].spies.push({ id: 2, at: 1, mission: 'books', ready: 0 }, { id: 3, at: 0, mission: 'watch', ready: 0 });
    history.saveReports('G', 7, 6, g, 0);
    const r = history.reports(7);
    expect(r[1]).toEqual({ day: 5, nation: 1, units: { infantry: 5 }, tens: true });
    expect(r[0]).toEqual({ day: 6, nation: 1, units: { infantry: 5 }, stock: g.nations[1].stock, income: viewFor(g, 1).income, tens: true });
    g.nations[0].spies = [{ id: 1, at: 1, mission: 'watch', ready: g.tick + 1 }]; // still on the way
    history.saveReports('G', 7, 7, g, 0);
    expect(history.reports(7)).toHaveLength(2);
    history.dropGame('G');
    expect(history.reports(7)).toEqual([]);
  });
});

test('on the server: everyone sees the results, curves need bronze, reports the key of the game', async () => {
  const DAY = 24 * 3600 * 1000, db = openDb(':memory:');
  const nation = WORLD.nations.findIndex((n) => n.name === 'Sweden');
  const start = () => startServer({ db, port: 0, stepMs: 3600_000, now: () => 20_000 * DAY, needAccount: true });
  let server = await start();
  let cookie = '';
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(`http://127.0.0.1:${server.port}${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, json: (await r.json()) as any };
  };
  try {
    expect((await call('GET', '/api/account/history')).status).toBe(401);
    await call('POST', '/api/account/create', { name: 'Anna K', email: 'a@example.com', password: 'long enough' });
    const { code, key } = (await call('POST', '/api/matches', { name: 'League', nation, open: true })).json;
    expect((await call('GET', '/api/account/history')).json).toEqual({ games: [] });
    expect((await call('GET', `/api/matches/${code}/reports`)).status).toBe(401);
    expect((await call('GET', `/api/matches/${code}/reports`, undefined, { 'x-player-key': key })).json).toEqual({ reports: [] });
    // the game is over when the server starts again: the result is written then
    await server.close();
    const state = createWorldGame(WORLD, { seed: 3, human: nation, rules: SCORE_RULES });
    state.tick = 80 * STEPS_PER_DAY;
    state.winner = nation;
    db.saveState(code, state);
    db.setStatus(code, 'finished', 777);
    server = await start();
    const [game] = (await call('GET', '/api/account/history')).json.games;
    expect(game).toMatchObject({ code, name: 'League', nation, ended: 777, days: 80, place: 1, players: 1, won: true, medals: 0 });
    expect(await call('GET', `/api/account/history/${code}`)).toMatchObject({ status: 403 });
    db.raw.prepare("INSERT INTO members (account, tier, until) VALUES (1, 'bronze', ?)").run(20_001 * DAY);
    expect((await call('GET', `/api/account/history/${code}`)).json).toEqual({ curves: [] });
    expect((await call('GET', '/api/account/history/NOPE')).status).toBe(404);
  } finally {
    await server.close();
  }
});

describe('on the page', () => {
  test('results in words', () => {
    const g = { won: false, alive: true, place: 3, players: 12 };
    expect(resultText(g)).toBe('3rd of 12 players');
    expect(resultText({ ...g, place: 11, alive: false })).toBe('Eliminated · 11th of 12 players');
    expect(resultText({ ...g, won: true })).toBe('Won, among 12 players');
  });
  test('clean numbers on the scales', () => {
    expect(ticks(1)).toEqual([0, 1]);
    expect(ticks(12)).toEqual([0, 5, 10, 15]);
    expect(ticks(640)).toEqual([0, 500, 1000]);
    for (const most of [0, 2, 3, 7, 33, 99, 101, 1250]) expect(ticks(most).at(-1)).toBeGreaterThanOrEqual(most);
  });
  test('the curves name every country, and show the last day in numbers', () => {
    const curves = [{ nation: 0, from: 1, points: [5, 77], provinces: [8, 9], units: [5, 12] }, { nation: 1, from: 2, points: [31], provinces: [7], units: [3] }];
    const html = renderToStaticMarkup(h(Curves, { curves, names: ['Sweden', 'Japan'] }));
    for (const s of ['Points', 'Provinces', 'Units in the armies', 'Sweden', '(you)', 'Japan', '>77<', '>31<', 'Every day as a table']) expect(html).toContain(s);
    expect(renderToStaticMarkup(h(Curves, { curves: [], names: [] }))).toContain('No days were recorded');
  });
  test('day by day is for members', () => {
    const game = { code: 'G', name: 'League', map: 'world' as const, nation: 0, ended: 0, days: 80, place: 2, players: 4, points: 500, won: false, alive: true, medals: 60 };
    expect(renderToStaticMarkup(h(GameRow, { game, tier: 'free' }))).not.toContain('Day by day');
    expect(renderToStaticMarkup(h('ul', null, h(GameRow, { game, tier: 'bronze' })))).toContain('Day by day');
  });
  test('earlier reports are shown in the file of the country they are about', () => {
    const reports = [{ day: 6, nation: 1, units: { infantry: 5, tank: 1 } }];
    expect(renderToStaticMarkup(h(OldReports, { reports }))).toContain('5 infantry, 1 tank');
    const sweden = WORLD.nations.findIndex((n) => n.name === 'Sweden'), v = viewFor(createWorldGame(WORLD, { seed: 1, human: sweden }), sweden);
    const at = (n: number) => v.provinces.findIndex((p) => p.owner === n);
    expect(countryInfo(v, at(1), true, () => undefined, reports)!.books).toBeDefined();
    expect(countryInfo(v, at(2), true, () => undefined, reports)!.books).toBeUndefined();
  });
});
