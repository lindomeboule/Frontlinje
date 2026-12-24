import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../../server/db';
import { GONE_MS, Holder, WAIT_MS } from '../../server/handover';
import { tiny } from '../sim/helpers';

const folder = mkdtempSync(join(tmpdir(), 'handover-')), kids: ChildProcess[] = [];
afterAll(async () => {
  for (const k of kids) k.kill('SIGKILL');
  await new Promise((r) => setTimeout(r, 300));
  rmSync(folder, { recursive: true, force: true });
});
/** time that only goes when somebody sleeps; `on` runs at every sleep */
const clock = (on: (t: number) => void = () => {}) => {
  let t = 1000;
  return { now: () => t, sleep: async (ms: number) => { t += ms; on(t); }, pass: (ms: number) => (t += ms) };
};

test('the first takes the games at once, and the next waits until they are let go of', async () => {
  const a = openDb(join(folder, 'a.db')), b = openDb(join(folder, 'a.db'));
  const ca = clock(), first = await Holder.take(a.raw, ca);
  expect([first.holds(), first.beat()]).toEqual([true, true]);
  let asked = 0;
  const cb = clock((t) => {
    if (!first.holds() || first.beat()) return;
    if (++asked === 3) first.release();
    expect(t).toBeLessThan(1000 + GONE_MS);
  });
  const waits: string[] = [], next = await Holder.take(b.raw, cb, () => waits.push('waiting'));
  expect(waits).toEqual(['waiting']);
  expect(asked).toBe(3);
  expect([next.holds(), first.holds(), next.beat()]).toEqual([true, false, true]);
  first.release(); // letting go twice takes nothing from the new one
  expect(next.holds()).toBe(true);
  a.close(), b.close();
});

test('one that is gone is waited for a few seconds, one that never lets go not for ever', async () => {
  const db = openDb(join(folder, 'b.db')), gone = await Holder.take(db.raw, clock());
  const c = clock(), next = await Holder.take(db.raw, c);
  expect(c.now()).toBeGreaterThanOrEqual(1000 + GONE_MS);
  expect(c.now()).toBeLessThan(1000 + GONE_MS + 500);
  expect(gone.holds()).toBe(false);
  let t = 0;
  const stubborn = { ...clock(), now: () => t }, held = await Holder.take(openDb(':memory:').raw, stubborn);
  expect(held.holds()).toBe(true);
  const live = clock((at) => void db.raw.prepare('UPDATE holder SET beat = ?').run(at)); // alive, but deaf
  await Holder.take(db.raw, live);
  expect(live.now()).toBeGreaterThanOrEqual(1000 + WAIT_MS);
  expect(next.holds()).toBe(false);
  db.close();
});

test('a server that has lost the games cannot write over them', async () => {
  const file = join(folder, 'c.db'), old = openDb(file), now = openDb(file);
  const a = await Holder.take(old.raw, clock());
  old.guard = () => a.holds();
  old.createMatch({ code: 'AAAAAA', name: 'x', creator: 1, status: 'running', state: tiny(), created: 0, papersFrom: 0 });
  const later = { ...tiny(), tick: 7 };
  old.saveState('AAAAAA', later);
  const b = await Holder.take(now.raw, clock());
  now.guard = () => b.holds();
  now.saveState('AAAAAA', { ...tiny(), tick: 9 });
  expect(() => old.saveState('AAAAAA', later)).toThrow(/Another server/);
  expect(() => old.saveStep('AAAAAA', later, [])).toThrow(/Another server/);
  expect(now.loadMatches('running').matches[0].state.tick).toBe(9);
  old.close(), now.close();
});

test('two real servers on one file: the new one waits, the old one saves and falls silent', async () => {
  const run = (port: number) => {
    const kid = spawn(process.execPath, ['--import', 'tsx', 'server/main.ts'], { env: { ...process.env, PORT: String(port), FRONTLINJE_DB: join(folder, 'd.db') } });
    kids.push(kid);
    let said = '';
    kid.stdout.on('data', (d) => (said += d)), kid.stderr.on('data', (d) => (said += d));
    return { said: () => said, until: async (what: RegExp) => { for (let i = 0; i < 300 && !what.test(said); i++) await new Promise((r) => setTimeout(r, 100)); expect(said).toMatch(what); } };
  };
  const old = run(18931);
  await old.until(/Frontlinje server on port/);
  const next = run(18932);
  await next.until(/Frontlinje server on port/);
  await old.until(/Server stopped, state saved/);
  expect(old.said()).toContain('A newer server takes over the games');
  expect(next.said()).toContain('Waiting for the server before this one');
  expect(kids[0].exitCode).toBeNull(); // it stays until it is told to quit
  await expect(fetch('http://127.0.0.1:18931/api/matches')).rejects.toThrow();
  expect((await fetch('http://127.0.0.1:18932/api/matches')).status).toBe(200);
}, 60_000);
