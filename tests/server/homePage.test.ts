import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../../server/app';
import { openDb } from '../../server/db';
import { OWN_STARTS_AFTER_MS, OWN_STARTS_WITH } from '../../server/match';
import { originOf, pageFor } from '../../server/page';
import { newsLines } from '../../src/game/lobby/text';
import { newsFor } from '../../src/match/news';
import { STEPS_PER_DAY } from '../../src/sim';
import { playableOn } from '../../src/world/scenarios';
import { seatOf } from '../../src/world/seats';
import { tiny } from '../sim/helpers';

const HOUR = 3600 * 1000, START = 20_000 * 24 * HOUR;
const HTML = '<html><head><title>Frontlinje</title></head><body></body></html>';

function freeCountries(n: number): number[] {
  const taken = new Set<number>();
  for (let i = 0; taken.size < n; i++) if (playableOn(i, 'world') && seatOf(i, taken) === 'free') taken.add(i);
  return [...taken];
}

async function site(db = openDb(':memory:'), more: object = {}, t0 = START) {
  let t = t0;
  const server = await startServer({ db, port: 0, stepMs: 2_000_000_000, now: () => t, trustProxy: true, ownMatch: true, idleCheckMs: 20, ...more });
  const base = `http://127.0.0.1:${server.port}`;
  let n = 0;
  return {
    server, db, base, at: (ms: number) => { t = START + ms; },
    list: async () => ((await (await fetch(base + '/api/matches')).json()) as any).matches as any[],
    info: async (code: string, key?: string) => (await (await fetch(`${base}/api/matches/${code}`, { headers: key ? { 'x-player-key': key } : {} })).json()) as any,
    join: async (code: string, nation: number) => {
      const r = await fetch(`${base}/api/matches/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.1.${++n}` }, body: JSON.stringify({ playerName: `P${n}`, nation }) });
      return { status: r.status, key: ((await r.json()) as any).key as string };
    },
  };
}
const until = async (ok: () => Promise<boolean>) => { for (let i = 0; i < 200; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 25)); } throw new Error('never'); };

test('there is always one open game to join; it starts when enough have joined, and a new one takes its place', async () => {
  const s = await site();
  try {
    const [own, ...rest] = await s.list();
    expect(rest).toEqual([]);
    expect(own).toMatchObject({ status: 'waiting', players: 0, joinable: true, fair: true, map: 'world', dayMs: 4 * HOUR });
    expect((await s.info(own.code)).startsBy).toEqual({ players: OWN_STARTS_WITH, at: null });
    const lands = freeCountries(OWN_STARTS_WITH);
    for (const [i, nation] of lands.entries()) {
      expect((await s.join(own.code, nation)).status).toBe(200);
      if (i === 0) expect((await s.info(own.code)).startsBy.at).toBe(START + OWN_STARTS_AFTER_MS);
    }
    const now = await s.list();
    expect(now.map((m) => [m.status, m.players]).sort()).toEqual([['running', OWN_STARTS_WITH], ['waiting', 0]]);
    expect((await s.info(own.code)).startsBy).toBeUndefined();
  } finally { await s.server.close(); }
});

test('with few players it starts a day after the first one, also when the server was started again meanwhile', async () => {
  const db = openDb(':memory:'), s = await site(db);
  const { code } = (await s.list())[0];
  const [land] = freeCountries(1), { key } = await s.join(code, land);
  s.at(4 * 24 * HOUR);
  expect(s.server.removeOldMatches()).not.toContain(code); // somebody waits in it
  await s.server.close();
  const again = await site(db, {}, START + OWN_STARTS_AFTER_MS - 1);
  try {
    expect((await again.info(code)).status).toBe('waiting');
    expect(await again.list()).toHaveLength(1);
    again.at(OWN_STARTS_AFTER_MS);
    await until(async () => (await again.info(code)).status === 'running');
    const you = (await again.info(code, key)).you;
    expect(you.news).toMatchObject({ battles: [], proposals: 0 });
    await until(async () => (await again.list()).length === 2);
  } finally { await again.server.close(); }
});

test('nobody joined: the game is kept fresh, and never one too many when the server is full', async () => {
  const s = await site();
  const old = (await s.list())[0].code;
  s.at(4 * 24 * HOUR);
  expect(s.server.removeOldMatches()).toEqual([old]);
  await until(async () => (await s.list()).length === 1);
  await s.server.close();
  const full = await site(openDb(':memory:'), { maxLive: 0 });
  try { expect(await full.list()).toEqual([]); } finally { await full.server.close(); }
});

test('the news of a game: fights, proposals to answer, and when the day is over', () => {
  const g = tiny();
  g.tick = STEPS_PER_DAY - 3;
  expect(newsFor(g, 0, 1000, 400)).toEqual({ battles: [], proposals: 0, nextDayMs: 2400 });
  g.armies[1].at = 1;
  g.armies[1].inBattle = true;
  g.proposals.push({ id: 1, from: 1, to: 0, kind: 'peace', trade: null, expires: g.tick + 5, rejected: false }, { id: 2, from: 0, to: 1, kind: 'peace', trade: null, expires: g.tick + 5, rejected: false });
  expect(newsFor(g, 0, 1000, 400)).toMatchObject({ battles: ['P1'], proposals: 1 });
  const lines = newsLines({ battles: ['P1'], proposals: 2, nextDayMs: 40 * 60_000 });
  expect(lines.map((l) => l.text.replace('\u00a0', ' '))).toEqual(['Battle in P1', '2 proposals wait', 'New day in 40 min']);
  expect(lines.map((l) => l.now)).toEqual([true, true, false]);
});

test('a shared link shows the game, and nothing in a name becomes part of the page', () => {
  const game = { code: 'ABC', name: `"><script>$&`, map: 'world' as const, players: 3, maxPlayers: 60, speed: '4×' };
  const html = pageFor(HTML, 'https://game.example', game);
  expect(html).not.toContain('<script>');
  expect(html).toContain('&#34;&#62;&#60;script&#62;$&#38;');
  expect(html).toContain('content="https://game.example/share.jpg"');
  expect(html).toContain('content="https://game.example/m/ABC"');
  expect(html).toContain('3 of 60 players');
  expect(pageFor(HTML, null, null)).not.toContain('og:image');
  expect(originOf(undefined, 'Game.example:80', true)).toBe('https://game.example:80');
  expect(originOf('https://real.example/', 'other.example', true)).toBe('https://real.example');
  for (const bad of ['a"b', 'a b', '<x>', 'a/b', '', undefined]) expect(originOf(undefined, bad, true)).toBeNull();
});

test('the page of a game is sent with its name', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'page-'));
  writeFileSync(join(dir, 'index.html'), HTML);
  const s = await site(openDb(':memory:'), { staticDir: dir, siteUrl: 'https://game.example' });
  try {
    const { code, name } = (await s.list())[0], r = await fetch(`${s.base}/m/${code.toLowerCase()}`), html = await r.text();
    expect(html).toContain(`<title>Join ${name} – Frontlinje</title>`);
    expect(Number(r.headers.get('content-length'))).toBe(Buffer.byteLength(html));
    expect(await (await fetch(s.base + '/m/NOSUCH')).text()).toContain('<title>Frontlinje</title>');
    expect(await (await fetch(s.base + '/', { method: 'HEAD' })).text()).toBe('');
  } finally {
    await s.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an open game of the server\'s own from before the secret missions gets them while it is empty, not once somebody has joined', async () => {
  const db = openDb(':memory:'), s = await site(db);
  const { code } = (await s.list())[0], [land, other] = freeCountries(2);
  await s.server.close();
  const old = () => db.raw.prepare("UPDATE matches SET state = json_remove(state, '$.rules.cards') WHERE code = ?").run(code);
  old();
  const again = await site(db);
  await until(async () => (await again.info(code)).cards === true);
  await again.server.close();
  // kept, and whoever joins gets a mission
  const third = await site(db);
  expect((await third.info(code)).cards).toBe(true);
  expect((await third.join(code, land)).status).toBe(200);
  await third.server.close();
  const stored = () => JSON.parse((db.raw.prepare('SELECT state FROM matches WHERE code = ?').get(code) as { state: string }).state);
  expect(stored().nations[land].mission).toBeDefined();
  old();
  const last = await site(db);
  try {
    expect((await last.join(code, other)).status).toBe(200);
    expect((await last.info(code)).cards).toBeUndefined();
  } finally { await last.server.close(); }
});
