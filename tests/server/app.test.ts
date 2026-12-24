import { mkdtempSync, rmSync } from 'node:fs';
import { layoutOf } from '../../src/world/scenarios';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { positiveIntOr, sendMessage, startServer } from '../../server/app';
import { openDb, type Db } from '../../server/db';
import { AWAY_MS } from '../../server/match';
import type { PushResult } from '../../server/push';
import type { ServerMessage } from '../../src/match/protocol';
import { STEPS_PER_DAY } from '../../src/sim/balance';
import type { Stock } from '../../src/sim/types';

// these matches are about the server, whichever country is played: the rule that small ones belong to the computer has its own test
vi.mock('../../src/world/seats', () => ({ seatOf: (n: number, taken: ReadonlySet<number>) => (taken.has(n) ? 'taken' : 'free') }));

type Server = Awaited<ReturnType<typeof startServer>>;
type Msg = ServerMessage;

const servers: Server[] = [];
const dbs: Db[] = [];
const clients: Client[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const c of clients.splice(0)) c.ws.terminate();
  for (const s of servers.splice(0)) await s.close();
  for (const d of dbs.splice(0)) d.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function serve(opts: Partial<Parameters<typeof startServer>[0]> & { db?: Db } = {}): Promise<{ server: Server; db: Db; base: string }> {
  const db = opts.db ?? openDb(':memory:');
  if (!opts.db) dbs.push(db);
  // the idle check runs rarely unless a test asks for it: tests jump the clock by hours
  const server = await startServer({ stepMs: 50, port: 0, idleCheckMs: 3_600_000, ...opts, db });
  servers.push(server);
  return { server, db, base: `http://127.0.0.1:${server.port}` };
}

async function api(base: string, method: string, path: string, body?: unknown, key?: string): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (key) headers['x-player-key'] = key;
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

/** a WebSocket client that keeps every message and lets a test wait for a specific one */
class Client {
  readonly all: Msg[] = [];
  readonly raw: string[] = [];
  private queue: Msg[] = [];
  private waiters: { pred: (m: Msg) => boolean; resolve: (m: Msg) => void }[] = [];
  readonly closed: Promise<{ code: number; reason: string }>;

  constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const text = data.toString();
      this.raw.push(text);
      const m = JSON.parse(text) as Msg;
      this.all.push(m);
      const w = this.waiters.findIndex((x) => x.pred(m));
      if (w >= 0) this.waiters.splice(w, 1)[0].resolve(m);
      else this.queue.push(m);
    });
    this.closed = new Promise((resolve) => ws.on('close', (code, reason) => resolve({ code, reason: reason.toString() })));
  }

  static async open(base: string): Promise<Client> {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws');
    const c = new Client(ws);
    clients.push(c);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    return c;
  }

  send(m: unknown): void {
    this.ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  }

  /** the first unconsumed message matching `pred`, now or when it comes */
  next<T extends Msg['t']>(t: T, pred: (m: Extract<Msg, { t: T }>) => boolean = () => true, ms = 10000): Promise<Extract<Msg, { t: T }>> {
    const p = (m: Msg): boolean => m.t === t && pred(m as Extract<Msg, { t: T }>);
    const i = this.queue.findIndex(p);
    if (i >= 0) return Promise.resolve(this.queue.splice(i, 1)[0] as Extract<Msg, { t: T }>);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no ${t} message within ${ms} ms`)), ms);
      this.waiters.push({ pred: p, resolve: (m) => { clearTimeout(timer); resolve(m as Extract<Msg, { t: T }>); } });
    });
  }
}

/** creates a match with Anna on nation 0 and Bo on nation 1, started */
async function twoPlayers(base: string): Promise<{ code: string; anna: string; bo: string }> {
  const created = await api(base, 'POST', '/api/matches', { name: 'Testworld', playerName: 'Anna', nation: 0 });
  expect(created.status).toBe(200);
  const { code, key: anna } = created.json as { code: string; key: string };
  const joined = await api(base, 'POST', `/api/matches/${code}/join`, { playerName: 'Bo', nation: 1 });
  expect(joined.status).toBe(200);
  const bo = (joined.json as { key: string }).key;
  expect((await api(base, 'POST', `/api/matches/${code}/start`, {}, anna)).status).toBe(200);
  return { code, anna, bo };
}

/** the tick of the newest view a client has received */
function lastTick(c: Client): number {
  const views = c.all.filter((m): m is Extract<Msg, { t: 'view' }> => m.t === 'view');
  return views.at(-1)?.view.tick ?? -1;
}

async function hello(base: string, key: string): Promise<Client> {
  const c = await Client.open(base);
  c.send({ t: 'hello', key });
  await c.next('welcome');
  return c;
}

test('create, join, start and receive views', async () => {
  const { base } = await serve();
  const created = await api(base, 'POST', '/api/matches', { name: 'Testworld', playerName: 'Anna', nation: 0 });
  expect(created.status).toBe(200);
  const { code, key: anna } = created.json;
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  expect(anna).toMatch(/^[A-Za-z0-9_-]{22}$/);

  const joined = await api(base, 'POST', `/api/matches/${code}/join`, { playerName: 'Bo', nation: 1 });
  expect(joined.status).toBe(200);
  const bo = joined.json.key;
  expect((await api(base, 'POST', `/api/matches/${code}/join`, { playerName: 'Cecilia', nation: 1 })).json).toEqual({ error: 'That country is already taken.' });

  const info = await api(base, 'GET', `/api/matches/${code}`);
  expect(info.status).toBe(200);
  expect(info.json).toMatchObject({ code, name: 'Testworld', status: 'waiting', creator: false, taken: [0, 1], day: 0 });
  expect(JSON.stringify(info.json)).not.toContain(anna);
  expect((await api(base, 'GET', `/api/matches/${code}`, undefined, anna)).json.creator).toBe(true);
  expect((await api(base, 'GET', '/api/matches/NOPE22')).status).toBe(404);

  // only the creator may start
  expect((await api(base, 'POST', `/api/matches/${code}/start`, {}, bo)).status).toBe(403);
  expect((await api(base, 'POST', `/api/matches/${code}/start`, {})).status).toBe(401);
  expect((await api(base, 'POST', `/api/matches/${code}/start`, {}, anna)).status).toBe(200);

  const a = await Client.open(base);
  a.send({ t: 'hello', key: anna });
  const b = await Client.open(base);
  b.send({ t: 'hello', key: bo });
  const wa = await a.next('welcome');
  const wb = await b.next('welcome');
  expect(wa.nation).toBe(0);
  expect(wa.match.creator).toBe(true);
  expect(wb.nation).toBe(1);
  expect(wb.match.creator).toBe(false);
  expect((await a.next('view')).view.me).toBe(0);
  expect((await b.next('view')).view.me).toBe(1);
  // the clock runs: later views come by themselves
  const later = await a.next('view', (m) => m.view.tick >= 2);
  expect(later.view.me).toBe(0);
  expect(later.clock).toMatchObject({ stepMs: 50, lastDay: 80 });
  expect((await b.next('view', (m) => m.view.tick >= 2)).view.me).toBe(1);
});

test('an order for another nation is applied to the sender', async () => {
  const { base } = await serve({ stepMs: 60000 });
  const { anna } = await twoPlayers(base);
  const a = await hello(base, anna);
  const first = (await a.next('view')).view;
  const target = first.nations.find((n) => n.id >= 2 && n.alive && n.relation === 'peace' && !n.atWarWith.includes(1));
  expect(target).toBeDefined();
  const t = target!.id;

  a.send({ t: 'order', id: 7, order: { type: 'declareWar', nation: 1, target: t } });
  const r = await a.next('result', (m) => m.id === 7);
  expect(r.result).toEqual({ ok: true });
  const after = (await a.next('view')).view;
  expect(after.nations[t].relation).toBe('war');
  expect(after.nations[t].atWarWith).toContain(0);
  expect(after.nations[1].atWarWith).not.toContain(t);
});

test('junk messages and a missing hello do not crash the server', async () => {
  const { base } = await serve({ helloMs: 300 });
  const { anna } = await twoPlayers(base);

  // no hello at all: closed after the hello time
  const silent = await Client.open(base);
  const closed = await silent.closed;
  expect(closed.code).toBe(4000);
  expect(silent.all).toEqual([]);

  // junk before hello is ignored, a wrong key is refused
  const junk = await Client.open(base);
  for (const m of ['nonsense', '{}', '[]', 'null', '{"t":"order","id":1,"order":{"type":"halt"}}', '{"t":"hello","key":42}']) junk.send(m);
  junk.send({ t: 'hello', key: 'AAAAAAAAAAAAAAAAAAAAAA' });
  expect((await junk.next('error')).message).toBe('Unknown key.');
  await junk.closed;

  // a message over the size limit closes only that socket
  const big = await Client.open(base);
  big.send('x'.repeat(20 * 1024));
  await big.closed;

  // junk after hello is ignored too
  const a = await hello(base, anna);
  for (const m of ['nonsense', '{"t":"order","id":"x"}', '{"t":"order","id":2,"order":null}', '{"t":"paper","day":-1}', '{"t":"weird"}']) a.send(m);
  a.send({ t: 'order', id: 3, order: { type: 'move', nation: 0, army: 999999, to: -5 } });
  expect((await a.next('result', (m) => m.id === 3)).result.ok).toBe(false);
  a.send({ t: 'ping' });
  const t1 = lastTick(a);
  const v2 = await a.next('view', (m) => m.view.tick >= t1 + 3);
  expect(v2.view.me).toBe(0);

  // HTTP junk
  expect((await api(base, 'POST', '/api/matches', 'not json')).status).toBe(400);
  expect((await api(base, 'POST', '/api/matches', { name: 'x'.repeat(20 * 1024), playerName: 'A', nation: 0 })).status).toBe(413);
  expect((await api(base, 'POST', '/api/matches', { name: '', playerName: 'A', nation: 0 })).json).toEqual({ error: 'Enter a name for the match.' });
  expect((await api(base, 'GET', '/api/nothing')).status).toBe(404);
  const t3 = lastTick(a);
  await a.next('view', (m) => m.view.tick >= t3 + 2);
});

test('the 21st order in a second is refused', async () => {
  const { base } = await serve({ stepMs: 60000 });
  const { anna } = await twoPlayers(base);
  const a = await hello(base, anna);
  for (let i = 1; i <= 21; i++) a.send({ t: 'order', id: i, order: { type: 'halt', nation: 0, army: -1 } });
  const results = [];
  for (let i = 1; i <= 21; i++) results.push(await a.next('result', (m) => m.id === i));
  for (const r of results.slice(0, 20)) expect(r.result).not.toEqual({ ok: false, reason: 'Too many orders at once.' });
  expect(results[20].result).toEqual({ ok: false, reason: 'Too many orders at once.' });
});

test('a second connection with the same key replaces the first', async () => {
  const { base } = await serve({ stepMs: 60000 });
  const { anna } = await twoPlayers(base);
  const first = await hello(base, anna);
  const second = await hello(base, anna);
  expect(await first.closed).toEqual({ code: 4001, reason: 'You connected from another device.' });
  second.send({ t: 'order', id: 1, order: { type: 'halt', nation: 0, army: -1 } });
  expect((await second.next('result')).id).toBe(1);
});

test('a restarted server resumes the match at the same tick with the same keys', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'frontlinje-app-'));
  dirs.push(dir);
  const file = join(dir, 'game.db');

  const db1 = openDb(file);
  const one = await serve({ db: db1 });
  const { anna } = await twoPlayers(one.base);
  const a = await hello(one.base, anna);
  await a.next('view', (m) => m.view.tick >= 3);
  a.ws.terminate();
  await one.server.close();
  servers.splice(servers.indexOf(one.server), 1);
  db1.close();

  const db2 = openDb(file);
  dbs.push(db2);
  const { matches, skipped } = db2.loadMatches('running');
  expect(skipped).toEqual([]);
  expect(matches).toHaveLength(1);
  const saved = matches[0].state.tick;
  expect(saved).toBeGreaterThanOrEqual(3);

  const two = await serve({ db: db2, stepMs: 60000 });
  const c = await Client.open(two.base);
  c.send({ t: 'hello', key: anna });
  const w = await c.next('welcome');
  expect(w.nation).toBe(0);
  expect(w.match.status).toBe('running');
  const v = await c.next('view');
  expect(v.view.tick).toBe(saved);
  // no catch-up: the next step is a whole step away
  expect(v.clock.nextStepAt).toBeGreaterThan(Date.now() + 50000);
});

/** every path in a message where a key named "stock" appears */
function stockPaths(x: unknown, path = ''): string[] {
  if (typeof x !== 'object' || x === null) return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(x)) {
    const p = path ? `${path}.${k}` : k;
    if (k === 'stock') out.push(p);
    out.push(...stockPaths(v, p));
  }
  return out;
}

test('a player only ever receives their own stock', async () => {
  const { base, db, server } = await serve({ stepMs: 1 });
  const { anna } = await twoPlayers(base);
  const a = await hello(base, anna);
  a.send({ t: 'order', id: 1, order: { type: 'setPolicy', nation: 5, tax: 30 } });
  await a.next('result', (m) => m.id === 1);
  // a whole day, with its newspaper
  const paper = await a.next('paper', () => true, 30000);
  expect(paper.paper.day).toBe(0);
  await a.next('view', (m) => m.view.tick >= STEPS_PER_DAY + 2, 30000);
  await server.close();
  servers.splice(servers.indexOf(server), 1);
  await a.closed;

  const state = db.loadMatches('running').matches[0].state;
  const own = state.nations[0].stock;
  const views = a.all.filter((m): m is Extract<Msg, { t: 'view' }> => m.t === 'view');
  expect(views.at(-1)!.view.tick).toBe(state.tick);
  expect(views.at(-1)!.view.stock).toEqual(own);
  for (const m of a.all) for (const p of stockPaths(m)) expect(p).toBe('view.stock');
  // the others' stock differs from ours, so the check above means something
  const others: Stock[] = state.nations.filter((n) => n.id !== 0).map((n) => n.stock);
  expect(others.some((s) => JSON.stringify(s) !== JSON.stringify(own))).toBe(true);
  for (const s of others) if (JSON.stringify(s) !== JSON.stringify(own)) for (const text of a.raw.slice(-3)) expect(text).not.toContain(JSON.stringify(s));
}, 60000);

test('an absent player gets throttled push notices and one takenOver; a gone subscription is cleared', async () => {
  let clock = 1_000_000;
  const sent: { sub: string; text: string; url: string }[] = [];
  let answer: PushResult = 'ok';
  const push = async (sub: string, payload: { text: string; url: string }): Promise<PushResult> => {
    sent.push({ sub, ...payload });
    return answer;
  };
  const { base, db } = await serve({ stepMs: 30, now: () => clock, push, pushKey: 'PUBLIC' });
  expect((await api(base, 'GET', '/api/push-key')).json).toEqual({ key: 'PUBLIC' });

  const { code, anna, bo } = await twoPlayers(base);
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };
  expect((await api(base, 'POST', '/api/push', { subscription })).status).toBe(401);
  expect((await api(base, 'POST', '/api/push', { subscription: { endpoint: 42 } }, bo)).status).toBe(400);
  expect((await api(base, 'POST', '/api/push', { subscription }, bo)).status).toBe(200);

  // Anna is connected, Bo is not: Anna declares war on Bo
  const a = await hello(base, anna);
  a.send({ t: 'order', id: 1, order: { type: 'declareWar', nation: 0, target: 1 } });
  expect((await a.next('result', (m) => m.id === 1)).result).toEqual({ ok: true });
  await a.next('view', (m) => m.view.tick >= 2);
  await vi.waitFor(() => expect(sent.some((s) => s.text.includes('declares war on you'))).toBe(true));
  expect(sent.every((s) => s.url === `/match/${code}` && s.sub === JSON.stringify(subscription))).toBe(true);
  expect(sent.filter((s) => s.text.includes('War!'))).toHaveLength(1);

  // 24 h later Bo counts as away: one takenOver push, not more
  clock += AWAY_MS;
  const tick = lastTick(a);
  await a.next('view', (m) => m.view.tick >= tick + 3);
  await vi.waitFor(() => expect(sent.filter((s) => s.text === 'The computer has taken over your country.')).toHaveLength(1));
  await a.next('view', (m) => m.view.tick >= tick + 6);
  expect(sent.filter((s) => s.text === 'The computer has taken over your country.')).toHaveLength(1);
  // Anna was connected the whole time and got nothing
  expect(sent.every((s) => s.sub === JSON.stringify(subscription))).toBe(true);

  // a gone subscription is cleared
  answer = 'gone';
  clock += 31 * 60 * 1000;
  const b = await hello(base, bo); // back, so not away any more
  b.ws.close();
  await b.closed;
  // let the server see Bo leave (it counts the visit until then) before time jumps again
  const t2 = lastTick(a);
  await a.next('view', (m) => m.view.tick >= t2 + 2);
  clock += AWAY_MS;
  await vi.waitFor(() => expect(db.playersOf(code).find((p) => p.nation === 1)!.push).toBeNull(), { timeout: 5000 });
}, 20000);

test('push key is 404 when push is off, and static files are served with an SPA fallback', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'frontlinje-static-'));
  dirs.push(dir);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Frontlinje</title>');
  writeFileSync(join(dir, 'app.js'), 'console.log(1)');
  const { base } = await serve({ staticDir: dir });
  expect((await api(base, 'GET', '/api/push-key')).status).toBe(404);
  const js = await fetch(base + '/app.js');
  expect(js.headers.get('content-type')).toContain('javascript');
  expect(await js.text()).toBe('console.log(1)');
  expect(await (await fetch(base + '/m/ABCDEF')).text()).toContain('Frontlinje');
  // the personal link is /m/CODE/play; the old /m/CODE/spela still opens the app
  expect(await (await fetch(base + '/m/ABCDEF/play')).text()).toContain('Frontlinje');
  expect(await (await fetch(base + '/m/ABCDEF/spela')).text()).toContain('Frontlinje');
  expect((await fetch(base + '/..%2f..%2fpackage.json')).status).not.toBe(500);
  expect(await (await fetch(base + '/..%2f..%2fpackage.json')).text()).toContain('Frontlinje');
  for (const res of [js, await fetch(base + '/m/ABCDEF'), await fetch(base + '/', { method: 'HEAD' })]) {
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  }
});

test('a push sender that throws does not stop this match or another from stepping', async () => {
  let clock = 1_000_000;
  let calls = 0;
  const push = (): Promise<PushResult> => {
    calls++;
    throw new Error('sync boom');
  };
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const { base } = await serve({ stepMs: 20, now: () => clock, push });
    const one = await twoPlayers(base);
    const two = await twoPlayers(base);
    const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'p', auth: 'a' } };
    for (const key of [one.bo, two.bo]) expect((await api(base, 'POST', '/api/push', { subscription }, key)).status).toBe(200);
    const a1 = await hello(base, one.anna);
    const a2 = await hello(base, two.anna);
    await a1.next('view', (m) => m.view.tick >= 1);
    clock += AWAY_MS; // both Bos turn away: a takenOver push each, and the sender throws
    await vi.waitFor(() => expect(calls).toBeGreaterThanOrEqual(2));
    const t1 = lastTick(a1);
    const t2 = lastTick(a2);
    await a1.next('view', (m) => m.view.tick >= t1 + 3);
    await a2.next('view', (m) => m.view.tick >= t2 + 3);
  } finally {
    warn.mockRestore();
    error.mockRestore();
  }
}, 20000);

test('waiting matches not started within 3 days are removed; started ones stay', async () => {
  let clock = 1_000_000;
  const { base, server, db } = await serve({ stepMs: 60000, now: () => clock });
  const old = (await api(base, 'POST', '/api/matches', { name: 'Gammal', playerName: 'Anna', nation: 0 })).json.code;
  const started = (await twoPlayers(base)).code;
  clock += 3 * 24 * 3600 * 1000 - 1000;
  const fresh = (await api(base, 'POST', '/api/matches', { name: 'Ny', playerName: 'Bo', nation: 2 })).json.code;
  expect(server.removeOldMatches()).toEqual([]);
  clock += 2000;
  expect(server.removeOldMatches()).toEqual([old]);
  expect((await api(base, 'GET', `/api/matches/${old}`)).status).toBe(404);
  expect((await api(base, 'GET', `/api/matches/${fresh}`)).status).toBe(200);
  expect((await api(base, 'GET', `/api/matches/${started}`)).status).toBe(200);
  expect(db.loadMatches('waiting').matches.map((m) => m.code)).toEqual([fresh]);
  expect(db.playersOf(old)).toEqual([]);
});

test('no more waiting matches than the cap', async () => {
  const { base } = await serve({ stepMs: 60000, maxWaiting: 2 });
  for (const name of ['A', 'B']) expect((await api(base, 'POST', '/api/matches', { name, playerName: 'P', nation: 0 })).status).toBe(200);
  const third = await api(base, 'POST', '/api/matches', { name: 'C', playerName: 'P', nation: 0 });
  expect(third.status).toBe(429);
  expect(third.json).toEqual({ error: 'The server has too many waiting matches right now. Try again later.' });
});

test('the order limit follows the player across a reconnect', async () => {
  const { base } = await serve({ stepMs: 60000, now: () => 5_000 });
  const { anna } = await twoPlayers(base);
  const first = await hello(base, anna);
  for (let i = 1; i <= 20; i++) first.send({ t: 'order', id: i, order: { type: 'halt', nation: 0, army: -1 } });
  await first.next('result', (m) => m.id === 20);
  const second = await hello(base, anna);
  await first.closed;
  second.send({ t: 'order', id: 21, order: { type: 'halt', nation: 0, army: -1 } });
  expect((await second.next('result', (m) => m.id === 21)).result).toEqual({ ok: false, reason: 'Too many orders at once.' });
});

test('positiveIntOr falls back on anything but a positive integer', () => {
  expect(positiveIntOr('8080', 1)).toBe(8080);
  for (const bad of [undefined, '', 'abc', '0', '-5', '1.5', 'NaN', '1e400']) expect(positiveIntOr(bad, 8787)).toBe(8787);
});

test('no more live matches than maxLive, waiting and running together', async () => {
  const { base } = await serve({ stepMs: 60000, maxLive: 2 });
  await twoPlayers(base); // running
  expect((await api(base, 'POST', '/api/matches', { name: 'B', playerName: 'P', nation: 0 })).status).toBe(200); // waiting
  const third = await api(base, 'POST', '/api/matches', { name: 'C', playerName: 'P', nation: 0 });
  expect(third.status).toBe(429);
  expect(third.json).toEqual({ error: 'The server is full right now. Try again later.' });
});

test('at most 5 new matches per address per hour', async () => {
  let clock = 1_000_000;
  const { base } = await serve({ stepMs: 60000, now: () => clock });
  for (let i = 0; i < 5; i++) expect((await api(base, 'POST', '/api/matches', { name: `M${i}`, playerName: 'P', nation: 0 })).status).toBe(200);
  const sixth = await api(base, 'POST', '/api/matches', { name: 'M6', playerName: 'P', nation: 0 });
  expect(sixth.status).toBe(429);
  expect(sixth.json).toEqual({ error: 'Too many tries. Wait a while.' });
  clock += 3600 * 1000;
  expect((await api(base, 'POST', '/api/matches', { name: 'M7', playerName: 'P', nation: 0 })).status).toBe(200);
});

/** a POST with an x-forwarded-for header */
async function postFrom(base: string, path: string, body: unknown, forwardedFor: string): Promise<number> {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': forwardedFor }, body: JSON.stringify(body) });
  await res.text();
  return res.status;
}

test('at most 20 joins and rejoins per address per hour; behind a proxy the forwarded address counts', async () => {
  const { base } = await serve({ stepMs: 60000, trustProxy: true });
  const code = (await api(base, 'POST', '/api/matches', { name: 'Stor', playerName: 'Anna', nation: 0 })).json.code;
  for (let i = 1; i <= 20; i++) expect(await postFrom(base, `/api/matches/${code}/join`, { playerName: `P${i}`, nation: i }, '203.0.113.7, 10.0.0.1')).toBe(200);
  expect(await postFrom(base, `/api/matches/${code}/join`, { playerName: 'P21', nation: 21 }, '203.0.113.7')).toBe(429);
  // rejoin counts against the same limit
  expect(await postFrom(base, `/api/matches/${code}/rejoin`, { nation: 22 }, '203.0.113.7')).toBe(429);
  // another address has its own count
  expect(await postFrom(base, `/api/matches/${code}/join`, { playerName: 'Q', nation: 23 }, '198.51.100.2')).toBe(200);
});

test('without trustProxy the forwarded address is ignored', async () => {
  const { base } = await serve({ stepMs: 60000 });
  for (let i = 0; i < 5; i++) expect(await postFrom(base, '/api/matches', { name: `M${i}`, playerName: 'P', nation: 0 }, `198.51.100.${i}`)).toBe(200);
  expect(await postFrom(base, '/api/matches', { name: 'M6', playerName: 'P', nation: 0 }, '198.51.100.99')).toBe(429);
});

test('a match needs at least two players to start', async () => {
  const { base } = await serve({ stepMs: 60000 });
  const { code, key } = (await api(base, 'POST', '/api/matches', { name: 'Ensam', playerName: 'Anna', nation: 0 })).json;
  const alone = await api(base, 'POST', `/api/matches/${code}/start`, {}, key);
  expect(alone.status).toBe(400);
  expect(alone.json).toEqual({ error: 'At least two players are needed to start.' });
  expect((await api(base, 'POST', `/api/matches/${code}/join`, { playerName: 'Bo', nation: 1 })).status).toBe(200);
  expect((await api(base, 'POST', `/api/matches/${code}/start`, {}, key)).status).toBe(200);
});

/** a socket that only records what happens to it */
function stubSocket(bufferedAmount: number) {
  return { readyState: WebSocket.OPEN, bufferedAmount, send: vi.fn(), terminate: vi.fn() };
}

test('a socket with a full buffer gets no views, and over 4 MB is cut off', () => {
  const view = { t: 'view', view: {}, clock: { tick: 0, nextStepAt: 0, stepMs: 1, lastDay: 0 } } as unknown as Msg;
  const result: Msg = { t: 'result', id: 1, result: { ok: true } };

  const fine = stubSocket(0);
  sendMessage(fine, view);
  expect(fine.send).toHaveBeenCalledTimes(1);

  const slow = stubSocket(1.5 * 1024 * 1024);
  sendMessage(slow, view);
  expect(slow.send).not.toHaveBeenCalled();
  sendMessage(slow, result);
  expect(slow.send).toHaveBeenCalledTimes(1);
  expect(slow.terminate).not.toHaveBeenCalled();

  const stuck = stubSocket(5 * 1024 * 1024);
  sendMessage(stuck, result);
  expect(stuck.send).not.toHaveBeenCalled();
  expect(stuck.terminate).toHaveBeenCalledTimes(1);
});

test('views after orders are coalesced: at most one per 250 ms, with the latest state', async () => {
  const { base } = await serve({ stepMs: 60000 });
  const { anna } = await twoPlayers(base);
  const a = await hello(base, anna);
  await a.next('view');
  await new Promise((r) => setTimeout(r, 300));
  const before = a.all.length;
  for (let i = 1; i <= 10; i++) a.send({ t: 'order', id: i, order: { type: 'setPolicy', nation: 0, tax: 10 + i } });
  await a.next('result', (m) => m.id === 10);
  await new Promise((r) => setTimeout(r, 700));
  const views = a.all.slice(before).filter((m): m is Extract<Msg, { t: 'view' }> => m.t === 'view');
  expect(views.length).toBeGreaterThanOrEqual(1);
  expect(views.length).toBeLessThanOrEqual(2);
  expect(views.at(-1)!.view.statecraft!.tax).toBe(20);
});

test('more than 50 messages in a second closes the connection with 1008', async () => {
  const { base } = await serve({ stepMs: 60000 });
  const { anna } = await twoPlayers(base);
  const a = await hello(base, anna);
  for (let i = 0; i < 51; i++) a.send({ t: 'ping' });
  expect((await a.closed).code).toBe(1008);
});

test('a connection silent for more than 60 s is cut off; one that speaks stays', async () => {
  let clock = 1_000_000;
  const { base } = await serve({ stepMs: 60000, now: () => clock, idleCheckMs: 20 });
  const { anna, bo } = await twoPlayers(base);
  const a = await hello(base, anna);
  const b = await hello(base, bo);
  clock += 59_000;
  b.send({ t: 'paper', day: 0 });
  await b.next('error');
  clock += 2_000;
  await a.closed;
  await new Promise((r) => setTimeout(r, 100));
  expect(b.ws.readyState).toBe(WebSocket.OPEN);
});

test('a push endpoint must be https on a known push service', async () => {
  const { base } = await serve({ stepMs: 60000 });
  const { anna } = await twoPlayers(base);
  const keys = { p256dh: 'p', auth: 'a' };
  const status = async (endpoint: string) => (await api(base, 'POST', '/api/push', { subscription: { endpoint, keys } }, anna)).status;
  for (const good of [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
    'https://web.push.apple.com/abc',
  ])
    expect(await status(good)).toBe(200);
  for (const bad of [
    'https://push.example/abc',
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com.evil.example/abc',
    'https://evil.example/.push.apple.com',
    'https://push.apple.com.evil.example/abc',
    'https://notify.windows.com.evil.example/x',
    'https://127.0.0.1/abc',
    'not a url',
  ])
    expect(await status(bad)).toBe(400);
});

test('an old link to a removed match gets 4004; an unknown key keeps 4003', async () => {
  let clock = 1_000_000;
  const { base, server } = await serve({ stepMs: 60000, now: () => clock });
  const { key } = (await api(base, 'POST', '/api/matches', { name: 'Gammal', playerName: 'Anna', nation: 0 })).json;
  clock += 3 * 24 * 3600 * 1000 + 1000;
  expect(server.removeOldMatches()).toHaveLength(1);
  const old = await Client.open(base);
  old.send({ t: 'hello', key });
  expect((await old.closed).code).toBe(4004);
  const unknown = await Client.open(base);
  unknown.send({ t: 'hello', key: 'AAAAAAAAAAAAAAAAAAAAAA' });
  expect((await unknown.closed).code).toBe(4003);
});

test('a match that runs out of days without a victory event still tells absent players', async () => {
  const db = openDb(':memory:');
  dbs.push(db);
  const sent: string[] = [];
  const push = async (_sub: string, payload: { text: string; url: string }): Promise<PushResult> => {
    sent.push(payload.text);
    return 'ok';
  };
  const one = await serve({ db, stepMs: 60000 });
  const { code, bo } = await twoPlayers(one.base);
  expect((await api(one.base, 'POST', '/api/push', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/b', keys: { p256dh: 'p', auth: 'a' } } }, bo)).status).toBe(200);
  await one.server.close();
  servers.splice(servers.indexOf(one.server), 1);
  // mid-day on the last day: the next step ends the match with no day change, so no score and no victory event
  const state = db.loadMatches('running').matches[0].state;
  state.rules = { ...state.rules, lastDay: 1 };
  state.tick = STEPS_PER_DAY + 5;
  db.saveState(code, state);

  await serve({ db, stepMs: 20, push });
  await vi.waitFor(() => expect(sent).toContain('The match is over.'));
  expect(db.loadMatches('finished').matches.map((m) => m.code)).toEqual([code]);
});

const AM = layoutOf('america').nations, ASIA = layoutOf('asia').nations[0];

describe('the settings of a match and the list of open ones', () => {
  const make = (base: string, more: object = {}) => api(base, 'POST', '/api/matches', { name: 'World', playerName: 'Anna', nation: 0, ...more });

  test('onlyOpenMatchesAreListedWithoutPlayersOrKeys', async () => {
    const { base } = await serve({ stepMs: 5000 });
    const priv = await make(base);
    const open = await make(base, { name: 'For all', pace: '1x', map: 'america', nation: AM[0], open: true });
    expect([priv.status, open.status]).toEqual([200, 200]);
    const list = await api(base, 'GET', '/api/matches');
    expect(list.json).toEqual({ matches: [{ code: open.json.code, name: 'For all', status: 'waiting', players: 1, maxPlayers: 8, map: 'america', day: 0, dayMs: 16 * 3600 * 1000, joinable: true }] });
    const mine = await api(base, 'GET', `/api/matches/${priv.json.code}`, undefined, priv.json.key);
    expect(mine.json).toMatchObject({ open: false, maxPlayers: 60, dayMs: 5000 * STEPS_PER_DAY, you: { nation: 0, points: 0, alive: true } });
    expect((await api(base, 'GET', `/api/matches/${priv.json.code}`)).json.you).toBeUndefined();
  });

  test('aMatchKeepsItsPaceAndSettingsThroughARestart', async () => {
    const { server, db, base } = await serve({ stepMs: 5000 });
    const { code, key } = (await make(base, { pace: '8x', map: 'asia', nation: ASIA, open: true })).json;
    // an open match may start with its creator alone
    expect((await api(base, 'POST', `/api/matches/${code}/start`, {}, key)).status).toBe(200);
    servers.splice(servers.indexOf(server), 1);
    await server.close();
    const again = await serve({ db, stepMs: 5000 });
    const c = await Client.open(again.base);
    c.send({ t: 'hello', key });
    expect((await c.next('welcome')).match).toMatchObject({ open: true, maxPlayers: 20, map: 'asia' });
    expect((await c.next('view')).clock.stepMs).toBe(50000);
    expect((await api(again.base, 'GET', '/api/matches')).json.matches).toHaveLength(1);
  });

  test('aPrivateMatchStillNeedsTwoAndAFullOneTakesNobodyMore', async () => {
    const { base } = await serve({ stepMs: 5000, trustProxy: true });
    const priv = (await make(base)).json;
    expect((await api(base, 'POST', `/api/matches/${priv.code}/start`, {}, priv.key)).status).toBe(400);
    const { code } = (await make(base, { map: 'america', nation: AM[0], open: true })).json;
    const join = (nation: number) => api(base, 'POST', `/api/matches/${code}/join`, { playerName: 'P' + nation, nation });
    expect((await join(0)).json.error).toBe('No such country.'); // Fiji is not in America
    for (let n = 1; n < 8; n++) expect((await join(AM[n])).status).toBe(200);
    expect((await join(AM[8])).json).toEqual({ error: 'The match is full.' });
    expect((await api(base, 'GET', '/api/matches')).json.matches[0]).toMatchObject({ players: 8, joinable: false });
  });

  test('oddSettingsAreRefused', async () => {
    const { base } = await serve({ stepMs: 5000 });
    expect((await make(base, { pace: 'warp' })).json.error).toMatch(/pace/);
    expect((await make(base, { map: 'moon' })).json.error).toMatch(/map/);
    expect((await make(base, { open: 'yes' })).status).toBe(400);
    expect((await make(base, { pace: 'toString' })).status).toBe(400);
  });
});

test('players write letters to each other: read, blocked, reported, and nobody else gets them', async () => {
  const { base, db } = await serve({ stepMs: 60_000 });
  const { code, anna, bo } = await twoPlayers(base);
  const cy = (await api(base, 'POST', `/api/matches/${code}/join`, { playerName: 'Cy', nation: 2 })).json.key;
  const [a, b, c] = [await hello(base, anna), await hello(base, bo), await hello(base, cy)];
  expect(await a.next('letters')).toEqual({ t: 'letters', letters: [], blocked: [] });
  a.send({ t: 'letter', to: [1], text: '  Shall we share the north?\u202e  ' });
  expect((await a.next('letter')).letter).toMatchObject({ from: 0, to: 1, text: 'Shall we share the north?' });
  const got = (await b.next('letter')).letter;
  expect(got).toMatchObject({ from: 0, to: 1, read: false });
  // opened, and still there when the game is opened again
  b.send({ t: 'opened', from: 0 });
  b.send({ t: 'report', letter: got.id });
  b.send({ t: 'block', nation: 0, on: true });
  expect((await b.next('letters', (m) => m.blocked.length > 0))).toMatchObject({ blocked: [0], letters: [{ read: true }] });
  expect(db.raw.prepare('SELECT text FROM letter_reports').all()).toEqual([{ text: 'Shall we share the north?' }]);
  // a blocked writer is not told, and nothing arrives
  a.send({ t: 'letter', to: [1, 2], text: 'Are you there?' });
  expect((await a.next('letter')).letter.text).toBe('Are you there?');
  expect((await c.next('letter')).letter).toMatchObject({ from: 0, to: 2 });
  const again = await hello(base, bo);
  expect((await again.next('letters')).letters).toHaveLength(1);
  expect(c.all.filter((m) => m.t === 'letter')).toHaveLength(1);
  // to nobody, to oneself, or something that is not a letter
  a.send({ t: 'letter', to: [0], text: 'Me' });
  expect((await a.next('error')).message).toContain('No player');
  // too many
  for (let i = 0; i < 30; i++) a.send({ t: 'letter', to: [2], text: `Letter ${i}` });
  expect((await a.next('error')).message).toContain('Wait');
});

test('allies talk all together, with signs on the map; whoever is not in it hears nothing', async () => {
  const { base } = await serve({ stepMs: 60_000 });
  const { code, key } = (await api(base, 'POST', '/api/matches', { name: 'T', playerName: 'Anna', nation: 0, open: true, teams: 2 })).json as { code: string; key: string };
  const keys = [key];
  for (const [i, team] of [[1, 1], [2, 2], [3, 2]]) keys.push((await api(base, 'POST', `/api/matches/${code}/join`, { playerName: 'P' + i, nation: i, team })).json.key);
  expect((await api(base, 'POST', `/api/matches/${code}/start`, {}, key)).status).toBe(200);
  const [a, b, c] = [await hello(base, keys[0]), await hello(base, keys[1]), await hello(base, keys[2])];
  expect(await a.next('talks')).toEqual({ t: 'talks', talks: [] });
  a.send({ t: 'talk', to: [1], text: 'North first', sign: { province: 4, kind: 'attack' } });
  expect((await a.next('talk')).talk.read).toBeUndefined();
  const heard = (await b.next('talk')).talk;
  expect(heard).toMatchObject({ from: 0, to: [1], text: 'North first', read: false, sign: { province: 4, kind: 'attack' } });
  // a new sign of the same player there takes the first one's place
  a.send({ t: 'talk', to: [1], text: '', sign: { province: 4, kind: 'defend' } });
  expect((await b.next('talk', (m) => m.talk.id === heard.id && m.talk.sign!.until === 0)).talk.id).toBe(heard.id);
  const second = (await b.next('talk', (m) => m.talk.sign?.kind === 'defend')).talk;
  b.send({ t: 'talkOpened', ids: [heard.id, second.id] });
  b.send({ t: 'takeDown', id: second.id }); // not theirs
  a.send({ t: 'takeDown', id: second.id });
  expect((await b.next('talk', (m) => m.talk.id === second.id && m.talk.sign!.until === 0)).talk.read).toBe(true);
  // the other team, both at once, a province that is not there
  a.send({ t: 'talk', to: [2], text: 'Psst' });
  expect((await a.next('error')).message).toContain('alliance has changed');
  a.send({ t: 'talk', to: [1, 2], text: 'Psst' });
  expect((await a.next('error')).message).toContain('alliance has changed');
  a.send({ t: 'talk', to: [1], text: '', sign: { province: 99999, kind: 'attack' } });
  expect((await a.next('error')).message).toContain('no such province');
  const again = await hello(base, keys[1]);
  expect((await again.next('talks')).talks.map((l) => l.read)).toEqual([true, true]);
  expect(c.all.filter((m) => m.t === 'talk')).toEqual([]);
});

test('a letter nobody is there to get is told of in a notice without its words', async () => {
  const sent: string[] = [];
  const { base, db } = await serve({ stepMs: 60_000, push: async (_s: string, p: { text: string }) => (sent.push(p.text), 'ok' as const) });
  const { code, anna } = await twoPlayers(base);
  db.setPush(db.playersOf(code)[1].id, '{}');
  const a = await hello(base, anna);
  a.send({ t: 'letter', to: [1], text: 'secret plan' });
  await a.next('letter');
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatch(/^New letter from /);
  expect(sent[0]).not.toContain('secret');
});

test('a game between teams takes a team in the join, and starts only when both are full', async () => {
  const { base } = await serve();
  expect((await api(base, 'POST', '/api/matches', { name: 'T', playerName: 'Anna', nation: 0, teams: 4 })).json).toEqual({ error: 'No such teams.' });
  const { code, key } = (await api(base, 'POST', '/api/matches', { name: 'T', playerName: 'Anna', nation: 0, open: true, teams: 2 })).json as { code: string; key: string };
  const join = (playerName: string, nation: number, team?: number) => api(base, 'POST', `/api/matches/${code}/join`, { playerName, nation, team });
  expect((await join('Bo', 1, 1)).status).toBe(200);
  expect((await join('Cy', 2, 1)).json).toEqual({ error: 'That team is full.' });
  expect((await join('Cy', 2, 2)).status).toBe(200);
  expect((await api(base, 'POST', `/api/matches/${code}/start`, {}, key)).json).toEqual({ error: 'Both teams must be full before the game can start.' });
  expect((await join('Di', 3, 2)).status).toBe(200);
  expect((await api(base, 'GET', '/api/matches')).json.matches[0]).toMatchObject({ teams: 2, players: 4, maxPlayers: 4, joinable: false });
  expect((await api(base, 'GET', `/api/matches/${code}`)).json.players.map((p: { team: number }) => p.team)).toEqual([1, 1, 2, 2]);
  expect((await api(base, 'POST', `/api/matches/${code}/start`, {}, key)).status).toBe(200);
});
