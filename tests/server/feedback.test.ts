import { startServer } from '../../server/app';
import { openDb } from '../../server/db';
import { FEEDBACK_KEPT_MS, FEEDBACK_MOST, FeedbackBox, ownerKeyOk } from '../../server/feedback';
import { cleanFeedback, FEEDBACK_MAX } from '../../src/match/feedback';

const KEY = 'only-for-this-test', open: { close(): Promise<void> }[] = [];
afterEach(async () => { for (const s of open.splice(0)) await s.close(); });

async function site(ownerKey: string | null = KEY) {
  let t = 1e12;
  const server = await startServer({ db: openDb(':memory:'), port: 0, stepMs: 2e9, idleCheckMs: 1e9, now: () => t, needAccount: true, trustProxy: true, ownerKey });
  open.push(server);
  const person = (n: number) => {
    let cookie = '';
    return async (path: string, body: unknown, headers: Record<string, string> = {}) => {
      const r = await fetch(`http://127.0.0.1:${server.port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'A browser', 'x-forwarded-for': `10.0.0.${n}`, ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify(body) });
      cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return { status: r.status, json: (await r.json()) as any };
    };
  };
  return { person, server, wait: (ms: number) => (t += ms) };
}
const said = (text: string, more: object = {}) => ({ kind: 'wrong', text, place: '/solo · To do', screen: '360×780 @2', ...more });

test('anyone may write, and only the password reads and deletes', async () => {
  const { person } = await site(), a = person(1), owner = person(2);
  expect((await a('/api/feedback', said('  The button\u202e does nothing\r\n\r\n\r\n\r\nSorry '))).json).toEqual({ ok: true });
  expect((await a('/api/account/create', { name: 'Major Test', email: 'a@example.com', password: 'long enough' })).status).toBe(200);
  await a('/api/feedback', said('An idea', { kind: 'idea' }));
  for (const key of ['', 'wrong password', undefined, 7, `${KEY} `]) {
    expect((await owner('/api/feedback/read', { key })).status).toBe(403);
    expect((await owner('/api/feedback/remove', { key, id: 1 })).status).toBe(403);
  }
  const { messages } = (await owner('/api/feedback/read', { key: KEY })).json;
  expect(messages).toMatchObject([{ kind: 'idea', name: 'Major Test' }, { kind: 'wrong', text: 'The button does nothing\n\nSorry', place: '/solo · To do', screen: '360×780 @2', browser: 'A browser', name: null }]);
  expect(JSON.stringify(messages)).not.toContain('example.com');
  expect((await owner('/api/feedback/remove', { key: KEY, id: messages[1].id })).status).toBe(200);
  expect((await owner('/api/feedback/remove', { key: KEY, id: messages[1].id })).status).toBe(404);
  // what an account has written goes with it
  expect((await a('/api/account/remove', { password: 'long enough' })).status).toBe(200);
  expect((await owner('/api/feedback/read', { key: KEY })).json.messages).toEqual([]);
});

test('empty, long and odd messages are refused, and so is one from another site or too many', async () => {
  const { person } = await site(), a = person(1);
  for (const bad of [said(''), said(' \u200b '), said('x'.repeat(FEEDBACK_MAX + 1)), said('x', { kind: 'spam' }), { text: 5 }, {}]) expect((await a('/api/feedback', bad)).status).toBe(400);
  expect((await a('/api/feedback', said('x'), { origin: 'https://elsewhere.example' })).status).toBe(403);
  const b = person(2);
  for (let i = 0; i < 20; i++) expect((await b('/api/feedback', said('x'))).status).toBe(200);
  expect((await b('/api/feedback', said('x'))).status).toBe(429);
});

test('without a password, or with a short one, nobody reads, but what is written is kept', async () => {
  for (const key of [null, '', 'short']) {
    const { person } = await site(key), a = person(1);
    expect((await a('/api/feedback', said('x'))).status).toBe(200);
    expect((await a('/api/feedback/read', { key: key ?? '' })).status).toBe(503);
  }
  expect(ownerKeyOk('', '')).toBe(false);
  expect(ownerKeyOk('short', 'short')).toBe(false);
});

test('messages go after half a year, and the oldest when there are too many', async () => {
  const { person, server, wait } = await site(), a = person(1), owner = person(2);
  await a('/api/feedback', said('old'));
  wait(FEEDBACK_KEPT_MS + 1);
  server.removeOldMatches();
  expect((await owner('/api/feedback/read', { key: KEY })).json.messages).toEqual([]);
  const db = openDb(':memory:'), box = new FeedbackBox(db.raw), f = cleanFeedback(said('x'))!;
  for (let i = 0; i < FEEDBACK_MOST + 3; i++) box.add(f, null, 'b', 1);
  expect(db.raw.prepare('SELECT COUNT(*) AS n, MIN(id) AS first FROM feedback').get()).toEqual({ n: FEEDBACK_MOST, first: 4 });
});
