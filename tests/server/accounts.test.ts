import { startServer } from '../../server/app';
import { openDb, type Db } from '../../server/db';
import { WORLD } from '../../src/world/world';

const HOUR = 3600 * 1000;
const NATION = WORLD.nations.findIndex((n) => n.name === 'Sweden'), OTHER = WORLD.nations.findIndex((n) => n.name === 'Japan');
const open: { close(): Promise<void> }[] = [];
afterEach(async () => { for (const s of open.splice(0)) await s.close(); });

async function site(more: object = {}, db: Db = openDb(':memory:')) {
  let t = 1_000_000;
  const mails: { to: string; text: string }[] = [];
  const server = await startServer({
    db, port: 0, stepMs: 60_000, idleCheckMs: HOUR * 100, now: () => t, needAccount: true, siteUrl: 'https://game.test',
    mail: async (to, _subject, text) => {
      mails.push({ to, text });
      return true;
    },
    ...more,
  });
  open.push(server);
  const base = `http://127.0.0.1:${server.port}`;
  /** a browser: it keeps the cookie it is given */
  const browser = () => {
    let cookie = '';
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
      return { status: r.status, json: (await r.json()) as any, set };
    };
    return { call, get cookie() { return cookie; }, set cookie(c: string) { cookie = c; } };
  };
  return { browser, mails, db, wait: (ms: number) => (t += ms) };
}
const anna = { name: 'Anna K', email: 'Anna@Example.com', password: 'correct horse' };
const league = (nation = NATION) => ({ name: 'League', nation, open: true });

test('an account is made, remembered in a cookie no script can read, and signs in and out', async () => {
  const { browser, db } = await site(), b = browser();
  expect((await b.call('GET', '/api/account')).json).toEqual({ account: null, mail: true });
  const made = await b.call('POST', '/api/account/create', anna);
  expect(made).toMatchObject({ status: 200, json: { account: { name: 'Anna K', email: 'anna@example.com' } } });
  expect(made.set).toMatch(/HttpOnly; SameSite=Lax/);
  expect((await b.call('GET', '/api/account')).json.account.name).toBe('Anna K');
  const stored = JSON.stringify([db.raw.prepare('SELECT * FROM accounts').all(), db.raw.prepare('SELECT * FROM sessions').all()]);
  expect(stored).not.toContain('correct horse');
  expect(stored).not.toContain(b.cookie.split('=')[1]);
  const was = b.cookie;
  await b.call('POST', '/api/account/logout', {});
  b.cookie = was; // a stolen copy of the cookie is worth nothing afterwards
  expect((await b.call('GET', '/api/account')).json.account).toBeNull();
  expect((await b.call('POST', '/api/account/login', { email: ' ANNA@example.com ', password: 'correct horse' })).status).toBe(200);
});

test('names and emails are one each, and poor ones are refused', async () => {
  const { browser } = await site(), b = browser();
  await b.call('POST', '/api/account/create', anna);
  expect((await b.call('POST', '/api/account/create', { ...anna, email: 'b@example.com', name: 'anna  k' })).json.error).toMatch(/name is taken/);
  expect((await b.call('POST', '/api/account/create', { ...anna, name: 'Berit' })).json.error).toMatch(/already an account/);
  const c = await site();
  for (const bad of [{ name: 'ab' }, { name: '<b>x</b>' }, { email: 'nobody' }, { password: 'short' }])
    expect((await c.browser().call('POST', '/api/account/create', { ...anna, ...bad })).status, JSON.stringify(bad)).toBe(400);
});

test('wrong passwords give the same answer for known and unknown emails, and soon have to wait', async () => {
  const { browser, wait } = await site(), b = browser();
  await b.call('POST', '/api/account/create', anna);
  const wrong = (email: string) => b.call('POST', '/api/account/login', { email, password: 'wrong password' });
  expect(await wrong('anna@example.com')).toEqual(await wrong('nobody@example.com'));
  for (let i = 0; i < 9; i++) await wrong('anna@example.com');
  expect((await b.call('POST', '/api/account/login', anna)).status).toBe(429);
  wait(HOUR / 4);
  expect((await b.call('POST', '/api/account/login', anna)).status).toBe(200);
}, 20_000);

test('a match needs an account, uses its name, and is found again from another browser', async () => {
  const { browser } = await site(), b = browser();
  expect((await b.call('POST', '/api/matches', { ...league(), playerName: 'Mallory' })).status).toBe(401);
  await b.call('POST', '/api/account/create', anna);
  const { code } = (await b.call('POST', '/api/matches', { ...league(), playerName: 'Mallory' })).json;
  expect((await b.call('GET', `/api/matches/${code}`)).json.players).toEqual([{ name: 'Anna K', nation: NATION }]);
  expect((await b.call('POST', `/api/matches/${code}/join`, { nation: OTHER })).json.error).toMatch(/already in/);
  const phone = browser();
  expect((await phone.call('POST', `/api/matches/${code}/enter`, {})).status).toBe(401);
  await phone.call('POST', '/api/account/login', anna);
  expect((await phone.call('GET', '/api/account/matches')).json.matches).toMatchObject([{ code, you: { nation: NATION } }]);
  const { key } = (await phone.call('POST', `/api/matches/${code}/enter`, {})).json;
  expect((await phone.call('GET', `/api/matches/${code}`, undefined, { 'x-player-key': key })).json).toMatchObject({ creator: true, you: { nation: NATION } });
  const other = browser();
  await other.call('POST', '/api/account/create', { name: 'Berit', email: 'berit@example.com', password: 'another one' });
  expect((await other.call('POST', `/api/matches/${code}/enter`, {})).status).toBe(403);
  expect((await other.call('POST', `/api/matches/${code}/join`, { nation: OTHER })).status).toBe(200);
});

test('a forgotten password is changed by a link that works once and for an hour, and shuts everyone else out', async () => {
  const { browser, mails, wait } = await site(), b = browser();
  await b.call('POST', '/api/account/create', anna);
  const { code, key } = (await b.call('POST', '/api/matches', league())).json;
  const lost = browser();
  expect(await lost.call('POST', '/api/account/forgot', { email: 'nobody@example.com' })).toMatchObject({ status: 200, json: { ok: true } });
  expect(mails).toEqual([]);
  const ask = async (): Promise<string> => {
    await lost.call('POST', '/api/account/forgot', { email: anna.email });
    return /https:\/\/game\.test\/account#reset=([\w-]+)/.exec(mails.at(-1)!.text)![1];
  };
  const first = await ask(), late = await ask();
  expect((await lost.call('POST', '/api/account/reset', { token: first, password: 'brand new one' })).status).toBe(400); // replaced by the later one
  wait(HOUR + 1);
  expect((await lost.call('POST', '/api/account/reset', { token: late, password: 'brand new one' })).status).toBe(400);
  const token = await ask();
  expect((await lost.call('POST', '/api/account/reset', { token, password: 'brand new one' })).status).toBe(200);
  expect((await lost.call('POST', '/api/account/reset', { token, password: 'once more now' })).status).toBe(400);
  expect((await b.call('GET', '/api/account')).json.account).toBeNull();
  expect((await b.call('GET', `/api/matches/${code}`, undefined, { 'x-player-key': key })).json.you).toBeUndefined();
  expect((await lost.call('POST', `/api/matches/${code}/enter`, {})).status).toBe(200);
  expect((await b.call('POST', '/api/account/login', anna)).status).toBe(401);
});

test('without a mail service a new password cannot be asked for', async () => {
  const { browser } = await site({ mail: null }), b = browser();
  expect((await b.call('GET', '/api/account')).json.mail).toBe(false);
  expect((await b.call('POST', '/api/account/forgot', { email: anna.email })).status).toBe(503);
});

test('an account can be removed with its password, and nothing of it is left', async () => {
  const { browser, db } = await site(), b = browser();
  await b.call('POST', '/api/account/create', anna);
  const { code } = (await b.call('POST', '/api/matches', league())).json;
  expect((await b.call('POST', '/api/account/remove', { password: 'wrong' })).status).toBe(401);
  expect((await b.call('POST', '/api/account/remove', { password: anna.password })).status).toBe(200);
  expect((await b.call('GET', `/api/matches/${code}`)).json.players[0].name).toBe('Former player');
  expect(JSON.stringify([db.raw.prepare('SELECT * FROM accounts').all(), db.raw.prepare('SELECT name, account FROM players').all()])).not.toMatch(/anna/i);
});

test('another site cannot act for whoever is signed in, and a session unused for long runs out', async () => {
  const { browser, wait } = await site(), b = browser();
  await b.call('POST', '/api/account/create', anna);
  expect((await b.call('POST', '/api/matches', league(), { origin: 'https://evil.test' })).status).toBe(403);
  wait(91 * 24 * HOUR);
  expect((await b.call('GET', '/api/account')).json.account).toBeNull();
});
