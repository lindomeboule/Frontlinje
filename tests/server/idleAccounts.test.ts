import { startServer } from '../../server/app';
import { openDb } from '../../server/db';
import { ACCOUNT_IDLE_MS, WARN_BEFORE_MS } from '../../server/accounts';
import { playableOn } from '../../src/world/scenarios';
import { seatOf } from '../../src/world/seats';

const DAY = 24 * 3600 * 1000, START = 20_000 * DAY;

async function site(mailWorks: boolean | null) {
  let t = START, works = mailWorks;
  const sent: { to: string; text: string }[] = [], db = openDb(':memory:');
  const server = await startServer({
    db, port: 0, stepMs: 3600_000 * 1000, now: () => t, needAccount: true, trustProxy: true,
    ...(mailWorks === null ? {} : { siteUrl: 'https://game.example', mail: async (to: string, _s: string, text: string) => { sent.push({ to, text }); return works!; } }),
  });
  const call = async (path: string, body: unknown, cookie = '') => {
    const r = await fetch(`http://127.0.0.1:${server.port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1', cookie }, body: JSON.stringify(body) });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', json: (await r.json()) as any };
  };
  const login = { email: 'anna@example.com', password: 'long enough' };
  const made = await call('/api/account/create', { name: 'Anna', ...login });
  return {
    server, db, sent, call, cookie: made.cookie,
    at: (ms: number) => { t = START + ms; }, setMail: (ok: boolean) => { works = ok; },
    logIn: () => call('/api/account/login', login),
    left: () => (db.raw.prepare('SELECT COUNT(*) AS n FROM accounts').get() as { n: number }).n,
  };
}

test('an unused account is warned a month before, once, and then removed', async () => {
  const s = await site(true);
  try {
    s.at(ACCOUNT_IDLE_MS - WARN_BEFORE_MS - DAY);
    expect(await s.server.tidyAccounts()).toEqual({ warned: 0, removed: 0 });
    s.at(ACCOUNT_IDLE_MS - WARN_BEFORE_MS);
    expect(await s.server.tidyAccounts()).toEqual({ warned: 1, removed: 0 });
    expect(await s.server.tidyAccounts()).toEqual({ warned: 0, removed: 0 });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0].to).toBe('anna@example.com');
    expect(s.sent[0].text).toContain('https://game.example/account');
    s.at(ACCOUNT_IDLE_MS - 1);
    expect(await s.server.tidyAccounts()).toEqual({ warned: 0, removed: 0 });
    s.at(ACCOUNT_IDLE_MS);
    s.db.raw.prepare("INSERT INTO medals (account, kind, ref, amount, at) VALUES (1, 'win', 'x', 5, 0)").run();
    expect(await s.server.tidyAccounts()).toEqual({ warned: 0, removed: 1 });
    expect(s.left()).toBe(0);
    expect(s.db.raw.prepare('SELECT COUNT(*) AS n FROM medals').get()).toEqual({ n: 0 });
    expect((await s.logIn()).status).toBe(401);
  } finally { await s.server.close(); }
});

test('logging in after the warning keeps the account for two more years', async () => {
  const s = await site(true);
  try {
    s.at(ACCOUNT_IDLE_MS - DAY);
    await s.server.tidyAccounts();
    expect((await s.logIn()).status).toBe(200);
    s.at(ACCOUNT_IDLE_MS + 60 * DAY);
    expect(await s.server.tidyAccounts()).toEqual({ warned: 0, removed: 0 });
    expect(s.left()).toBe(1);
  } finally { await s.server.close(); }
});

test('using the site without logging in again counts as use', async () => {
  const s = await site(true);
  try {
    s.at(60 * DAY);
    await fetch(`http://127.0.0.1:${s.server.port}/api/account`, { headers: { cookie: s.cookie } });
    s.at(ACCOUNT_IDLE_MS + 20 * DAY);
    expect((await s.server.tidyAccounts()).removed).toBe(0);
    s.at(ACCOUNT_IDLE_MS + 20 * DAY + WARN_BEFORE_MS - DAY);
    expect((await s.server.tidyAccounts()).removed).toBe(0); // a late warning still gives a whole month
    s.at(ACCOUNT_IDLE_MS + 20 * DAY + WARN_BEFORE_MS + 40 * DAY);
    expect((await s.server.tidyAccounts()).removed).toBe(1);
  } finally { await s.server.close(); }
});

test('nobody is removed without a warning: no mail service, or a mail that failed', async () => {
  const none = await site(null), broken = await site(false);
  try {
    for (const s of [none, broken]) {
      s.at(ACCOUNT_IDLE_MS * 2);
      expect(await s.server.tidyAccounts()).toEqual({ warned: 0, removed: 0 });
      expect(s.left()).toBe(1);
    }
    await broken.server.tidyAccounts();
    expect(broken.sent).toHaveLength(1); // not tried again every hour
    broken.setMail(true);
    broken.at(ACCOUNT_IDLE_MS * 2 + DAY);
    expect(await broken.server.tidyAccounts()).toEqual({ warned: 1, removed: 0 });
  } finally { await none.server.close(); await broken.server.close(); }
});

test('an account in a game or with a membership is left alone', async () => {
  const s = await site(true);
  try {
    const nation = Array.from({ length: 300 }, (_, i) => i).find((i) => playableOn(i, 'world') && seatOf(i, new Set()) === 'free')!;
    expect((await s.call('/api/matches', { name: 'League', nation, open: true }, s.cookie)).status).toBeLessThan(300);
    s.at(ACCOUNT_IDLE_MS);
    expect(await s.server.tidyAccounts()).toEqual({ warned: 0, removed: 0 });
    s.server.removeOldMatches();
    s.db.raw.prepare("INSERT INTO members (account, tier, until) VALUES (1, 'gold', ?)").run(START + ACCOUNT_IDLE_MS + 5 * DAY);
    expect(await s.server.tidyAccounts()).toEqual({ warned: 0, removed: 0 });
    s.at(ACCOUNT_IDLE_MS + 5 * DAY);
    expect(await s.server.tidyAccounts()).toEqual({ warned: 1, removed: 0 });
  } finally { await s.server.close(); }
});

test('accounts from before this was counted start their two years now', async () => {
  const { Accounts } = await import('../../server/accounts');
  const db = openDb(':memory:');
  db.raw.exec("CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, created INTEGER NOT NULL); INSERT INTO accounts (name, name_key, email, salt, hash, created) VALUES ('Old', 'old', 'old@example.com', 's', 'h', 1)");
  new Accounts(db.raw, () => START);
  expect(db.raw.prepare('SELECT seen, warned FROM accounts').get()).toEqual({ seen: START, warned: null });
});
