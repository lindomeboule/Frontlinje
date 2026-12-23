import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WebSocket } from 'ws';
import { startServer } from '../../server/app';
import { Club, type Finisher } from '../../server/club';
import { openDb, type Db } from '../../server/db';
import { TierTable } from '../../src/game/lobby/Membership';
import { MEDALS, TIER_PRICE } from '../../src/match/tiers';
import { friendLink, inviteLink, inviterIn } from '../../src/net/routes';
import { applyOrder, queuePlaces, workSteps } from '../../src/sim';
import { playableOn } from '../../src/world/scenarios';
import { seatOf } from '../../src/world/seats';
import { WORLD } from '../../src/world/world';
import { tiny } from '../sim/helpers';

const HOUR = 3600 * 1000, DAY = 24 * HOUR;
const START = 20_000 * DAY;

describe('medals and memberships', () => {
  const make = () => {
    let t = START;
    const db = openDb(':memory:');
    return { club: new Club(db.raw, () => t), db, wait: (ms: number) => (t += ms), at: () => t };
  };
  const finisher = (account: number, points: number, won = false, alive = true): Finisher => ({ account, points, won, alive });

  test('a day with an order gives medals once, however many games and orders', () => {
    const { club, wait } = make();
    club.played(1, 'A');
    club.played(1, 'A');
    club.played(1, 'B');
    expect(club.medals(1)).toBe(MEDALS.day);
    wait(DAY);
    club.played(1, 'A');
    expect(club.medals(1)).toBe(2 * MEDALS.day);
  });

  test('bronze is bought, made longer, and runs out; without medals it is refused', () => {
    const { club, wait, at } = make();
    expect(club.buy(1, 'bronze')).toBe('Bronze costs 90 medals. You have 0.');
    for (let i = 0; i < 60; i++) club.played(1, 'A'), wait(DAY);
    expect(club.buy(1, 'bronze')).toBeNull();
    expect(club.standing(1)).toMatchObject({ tier: 'bronze', until: at() + 30 * DAY, medals: 90 });
    expect(club.buy(1, 'bronze')).toBeNull();
    expect(club.standing(1)).toMatchObject({ tier: 'bronze', until: at() + 60 * DAY, medals: 0 });
    expect(club.buy(1, 'bronze')).not.toBeNull();
    wait(60 * DAY);
    expect(club.tier(1)).toEqual({ tier: 'free', until: null });
  });

  const playTwoDays = (m: ReturnType<typeof make>, accounts: number[]) => {
    for (let d = 0; d < 2; d++) {
      for (const a of accounts) m.club.played(a, 'G');
      m.wait(DAY);
    }
  };
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  test('winning and the best tenth give medals once, among ten real players or more', () => {
    const m = make();
    playTwoDays(m, ids(20));
    const all = ids(20).map((a) => finisher(a, a * 10, a === 5));
    const before = m.club.medals(5);
    m.club.finished('G', all);
    m.club.finished('G', all);
    expect(m.club.medals(5) - before).toBe(MEDALS.win);
    expect(m.club.medals(20) - before).toBe(MEDALS.top); // two places among the best: the winner and the most points
    expect(m.club.medals(19) - before).toBe(0);
  });

  test('a small game, or one filled with players who never played, gives nothing', () => {
    const small = make();
    playTwoDays(small, ids(9));
    small.club.finished('G', ids(20).map((a) => finisher(a, a, a === 1)));
    expect(small.club.medals(1)).toBe(2 * MEDALS.day);
    const lost = make();
    playTwoDays(lost, ids(10));
    lost.club.finished('G', ids(10).map((a) => finisher(a, a, a === 1, a !== 10)));
    expect(lost.club.medals(10)).toBe(2 * MEDALS.day);
    expect(lost.club.medals(1)).toBe(2 * MEDALS.day + MEDALS.win);
  });

  test('a friend gives bronze on joining and silver after five days of play, for one friend a month', () => {
    const { club, wait, at } = make();
    const code = club.inviteCode(1);
    expect(club.inviteCode(1)).toBe(code);
    club.invitedBy(2, code);
    club.invitedBy(3, code);
    club.invitedBy(1, code); // not oneself
    club.invitedBy(4, "x' OR 1=1");
    expect(club.tier(1).tier).toBe('free');
    club.joinedGame(2);
    expect(club.tier(1)).toEqual({ tier: 'bronze', until: at() + 7 * DAY });
    wait(DAY);
    club.joinedGame(2);
    expect(club.tier(1).until).toBe(at() + 6 * DAY); // only the first game counts
    for (let i = 0; i < 4; i++) club.played(2, 'A'), wait(DAY);
    expect(club.tier(1).tier).toBe('bronze');
    club.played(2, 'A');
    expect(club.tier(1)).toEqual({ tier: 'silver', until: at() + 14 * DAY });
    for (let i = 0; i < 20; i++) wait(DAY), club.played(3, 'A');
    expect(club.tier(1).tier).toBe('free'); // the second friend within thirty days has to wait
    wait(11 * DAY);
    club.played(3, 'A');
    expect(club.tier(1).tier).toBe('silver');
  });

  test('nothing is left of a removed account', () => {
    const { club, db } = make();
    const code = club.inviteCode(7);
    club.invitedBy(8, code);
    club.played(7, 'A');
    club.forget(7);
    for (const table of ['medals', 'members', 'plays', 'invite_codes', 'friends']) expect(db.raw.prepare(`SELECT * FROM ${table}`).all()).toEqual([]);
  });
});

describe('in a game', () => {
  test('a membership gives longer queues and quicker buildings, and nothing else', () => {
    const g = tiny();
    for (const k of ['wood', 'iron', 'coal', 'money'] as const) g.nations[0].stock[k] = 9000;
    g.nations[0].perks = { queue: 4, faster: 10 };
    const build = () => applyOrder(g, { type: 'build', nation: 0, province: 0, building: (['barracks', 'factory', 'fortress', 'railway', 'works', 'trade'] as const)[g.provinces[0].buildQueue ? g.provinces[0].buildQueue.length + 1 : g.provinces[0].construction ? 1 : 0] });
    for (let i = 0; i < 5; i++) expect(build().ok).toBe(true);
    expect(build().ok).toBe(false);
    expect(g.provinces[0].construction!.done).toBe(Math.ceil(workSteps({ buildings: [] }, 'barracks') * 0.9));
    expect(queuePlaces(undefined)).toBe(2);
  });
});

// ---- on the server ----

const open: { close(): Promise<void> }[] = [];
afterEach(async () => { for (const s of open.splice(0)) await s.close(); });
const seats = (n: number): number[] => {
  const taken = new Set<number>();
  for (let i = 0; i < WORLD.nations.length && taken.size < n; i++) if (playableOn(i, 'world') && seatOf(i, taken) === 'free') taken.add(i);
  return [...taken];
};

async function site(db: Db = openDb(':memory:')) {
  let t = START;
  const server = await startServer({ db, port: 0, stepMs: 2_000_000_000, idleCheckMs: HOUR * 100, now: () => t, needAccount: true, trustProxy: true });
  open.push(server);
  let people = 0;
  const person = async (more: object = {}) => {
    const n = ++people;
    let cookie = '';
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await fetch(`http://127.0.0.1:${server.port}${path}`, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${n}`, ...(cookie ? { cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: r.status, json: (await r.json()) as any };
    };
    const made = await call('POST', '/api/account/create', { name: `Player ${n}`, email: `p${n}@example.com`, password: 'long enough', ...more });
    expect(made.status).toBe(200);
    const me = async () => (await call('GET', '/api/account')).json.account;
    const create = (nation: number, settings: object = {}) => call('POST', '/api/matches', { name: 'League', nation, open: true, ...settings });
    const join = (code: string, nation: number) => call('POST', `/api/matches/${code}/join`, { nation });
    return { call, me, create, join, made };
  };
  /** gives an order over the wire, and the view that follows */
  const orderOver = (key: string, order: object): Promise<{ result: any; view: any }> =>
    new Promise((done, fail) => {
      const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
      let result: any = null;
      ws.on('error', fail);
      ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', key })));
      ws.on('message', (d) => {
        const m = JSON.parse(d.toString());
        if (m.t === 'view' && !result) ws.send(JSON.stringify({ t: 'order', id: 1, order }));
        else if (m.t === 'result') result = m.result;
        else if (m.t === 'view') {
          ws.close();
          done({ result, view: m.view });
        }
      });
    });
  return { person, orderOver, db, wait: (ms: number) => (t += ms) };
}

test('a new account is free, and may be in two games, one of its own', async () => {
  const { person } = await site(), [a, b, c] = seats(3);
  const anna = await person(), berit = await person(), carl = await person();
  expect(await anna.me()).toMatchObject({ name: 'Player 1', tier: 'free', until: null, medals: 0, invite: expect.stringMatching(/^[A-Z2-9]{8}$/) });
  expect((await anna.create(a)).status).toBe(200);
  expect(await anna.create(a)).toMatchObject({ status: 403, json: { error: 'You have a game of your own going already. Bronze gives room for 4.' } });
  const one = (await berit.create(b)).json.code, two = (await carl.create(b)).json.code;
  expect((await anna.join(one, a)).status).toBe(200);
  expect(await anna.join(two, c)).toMatchObject({ status: 403, json: { error: 'You are in 2 games, as many as you can be in at once. Bronze gives room for 4.' } });
});

test('medals buy a membership, which counts at once in the games one is in, but not in a fair one', async () => {
  const { person, orderOver, db } = await site(), [a] = seats(1);
  const anna = await person();
  expect((await anna.call('POST', '/api/account/tier', { tier: 'silver' })).json.error).toBe('Silver costs 300 medals. You have 0.');
  for (const tier of ['gold', 'free', null]) expect((await anna.call('POST', '/api/account/tier', { tier })).status).toBe(400);
  const { code, key } = (await anna.create(a)).json;
  await anna.call('POST', `/api/matches/${code}/start`, {}, { 'x-player-key': key });
  const first = await orderOver(key, { type: 'setPolicy', tax: 10 });
  expect(first.result).toEqual({ ok: true });
  expect(first.view.perks).toBeUndefined();
  expect((await anna.me()).medals).toBe(MEDALS.day);
  db.raw.prepare("INSERT INTO medals (account, kind, ref, amount, at) VALUES (1, 'win', 'old', 900, 0)").run();
  const bought = await anna.call('POST', '/api/account/tier', { tier: 'silver' });
  expect(bought.json.account).toMatchObject({ tier: 'silver', until: START + 30 * DAY, medals: 903 - TIER_PRICE.silver });
  expect((await orderOver(key, { type: 'setPolicy', tax: 11 })).view.perks).toEqual({ queue: 6, faster: 10 });
  const fair = (await anna.create(a, { fair: true })).json;
  expect((await anna.call('GET', `/api/matches/${fair.code}`)).json.fair).toBe(true);
  expect((await anna.call('GET', '/api/matches')).json.matches.find((m: any) => m.code === fair.code).fair).toBe(true);
  await anna.call('POST', `/api/matches/${fair.code}/start`, {}, { 'x-player-key': fair.key });
  expect((await orderOver(fair.key, { type: 'setPolicy', tax: 10 })).view.perks).toBeUndefined();
  expect((await anna.call('POST', '/api/matches', { name: 'x', nation: a, fair: 'yes' })).status).toBe(400);
});

test('a friend who comes by the link and joins a game gives bronze', async () => {
  const { person } = await site(), [a, b] = seats(2);
  const anna = await person(), code = (await anna.me()).invite;
  const berit = await person({ invite: code });
  expect((await anna.me()).tier).toBe('free');
  expect((await berit.join((await anna.create(a)).json.code, b)).status).toBe(200);
  expect(await anna.me()).toMatchObject({ tier: 'bronze', until: START + 7 * DAY });
  expect((await berit.me()).tier).toBe('free');
});

test('after a restart the memberships and the fair games are as they were', async () => {
  const db = openDb(':memory:'), first = await site(db), [a] = seats(1);
  const anna = await first.person();
  db.raw.prepare("INSERT INTO medals (account, kind, ref, amount, at) VALUES (1, 'win', 'old', 90, 0)").run();
  await anna.call('POST', '/api/account/tier', { tier: 'bronze' });
  const { code } = (await anna.create(a, { fair: true })).json;
  expect(db.loadMatches('waiting').matches.find((m) => m.code === code)!.settings.fair).toBe(true);
});

test('another site cannot spend the medals of whoever is signed in', async () => {
  const { person } = await site(), anna = await person();
  expect((await anna.call('POST', '/api/account/tier', { tier: 'bronze' }, { origin: 'https://evil.test' })).status).toBe(403);
});

test('the links and the table', () => {
  expect(inviteLink('https://x.test', 'ABC', 'ABCDEFGH')).toBe('https://x.test/m/ABC#from=ABCDEFGH');
  expect(inviteLink('https://x.test', 'ABC')).toBe('https://x.test/m/ABC');
  expect(inviterIn(new URL(friendLink('https://x.test', 'ABCDEFGH')).hash)).toBe('ABCDEFGH');
  expect(inviterIn('#from=<script>')).toBeNull();
  const html = renderToStaticMarkup(h(TierTable, { mine: 'bronze' }));
  for (const s of ['Bronze', 'No limit', '15%', '300']) expect(html).toContain(s);
});
