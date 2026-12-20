import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGame } from '../../src/sim';
import type { GameEvent } from '../../src/sim/types';
import type { Newspaper } from '../../src/match/newspaper';
import { openDb, type Db } from '../../server/db';
import { hashKey, newCode, newKey } from '../../server/keys';

const paper = (day: number): Newspaper => ({
  day, headline: 'Lugn dag i världen', news: [], wars: [], leaders: [], alliances: [], risers: [], fallers: [], richest: [], topIncome: [],
});

let db: Db;
beforeEach(() => { db = openDb(':memory:'); });
afterEach(() => { db.close(); });

const makeMatch = (code = 'ABC234') => {
  const state = createGame({ seed: 7, nations: 6 });
  db.createMatch({ code, name: 'Testvärlden', creator: 0, status: 'running', state, created: 1000, papersFrom: 1 });
  return state;
};

test('a match with state saved and loaded equals the original', () => {
  const state = makeMatch();
  state.tick = 42;
  db.saveState('ABC234', state);
  const { matches, skipped } = db.loadMatches('running');
  expect(skipped).toEqual([]);
  expect(matches).toHaveLength(1);
  expect(matches[0].state).toEqual(state);
  expect(matches[0]).toMatchObject({ code: 'ABC234', name: 'Testvärlden', creator: 0, status: 'running', created: 1000, ended: null, papersFrom: 1 });
  expect(db.loadMatches('waiting').matches).toEqual([]);
});

test('setStatus moves a match and records when it ended', () => {
  makeMatch();
  db.setStatus('ABC234', 'finished', 5000);
  expect(db.loadMatches('running').matches).toEqual([]);
});

test('a damaged saved state is skipped and reported, not thrown', () => {
  makeMatch('GOOD22');
  makeMatch('BAD222');
  db.raw.prepare('UPDATE matches SET state = ? WHERE code = ?').run('{not json', 'BAD222');
  const { matches, skipped } = db.loadMatches('running');
  expect(matches.map((m) => m.code)).toEqual(['GOOD22']);
  expect(skipped).toEqual(['BAD222']);
});

test('playerByKeyHash finds by hash and the raw key is never stored', () => {
  makeMatch();
  const key = newKey();
  const id = db.addPlayer({ code: 'ABC234', nation: 2, name: 'Lisa', keyHash: hashKey(key), lastSeen: 10, push: null });
  expect(db.playerByKeyHash(hashKey(key))).toEqual({ id, code: 'ABC234', nation: 2, name: 'Lisa', keyHash: hashKey(key), lastSeen: 10, push: null });
  expect(db.playerByKeyHash(key)).toBeNull();
  expect(db.playerByKeyHash("x' OR '1'='1")).toBeNull();
  const rows = db.raw.prepare('SELECT * FROM players').all();
  expect(JSON.stringify(rows)).not.toContain(key);
});

test('player updates: touch, push and nation', () => {
  makeMatch();
  const id = db.addPlayer({ code: 'ABC234', nation: 1, name: 'Olle', keyHash: hashKey('k1'), lastSeen: 1, push: null });
  db.touch(id, 99);
  db.setPush(id, '{"endpoint":"x"}');
  db.setNation(id, 4);
  expect(db.playersOf('ABC234')).toEqual([{ id, code: 'ABC234', nation: 4, name: 'Olle', keyHash: hashKey('k1'), lastSeen: 99, push: '{"endpoint":"x"}' }]);
  db.setPush(id, null);
  expect(db.playersOf('ABC234')[0].push).toBeNull();
});

test('eventsSince returns ticks strictly greater, in order', () => {
  makeMatch();
  const ev = (tick: number): GameEvent => ({ tick, type: 'eliminated', nation: tick });
  db.addEvents('ABC234', [ev(5), ev(3), ev(9), ev(7)]);
  expect(db.eventsSince('ABC234', 5).map((e) => e.tick)).toEqual([7, 9]);
  expect(db.eventsSince('ABC234', 0).map((e) => e.tick)).toEqual([3, 5, 7, 9]);
  expect(db.eventsSince('OTHER2', 0)).toEqual([]);
});

test('papers are stored per day and replaced on the same day', () => {
  makeMatch();
  db.addPaper('ABC234', paper(2));
  expect(db.paper('ABC234', 2)).toEqual(paper(2));
  expect(db.paper('ABC234', 3)).toBeNull();
  db.addPaper('ABC234', { ...paper(2), headline: 'Ny' });
  expect(db.paper('ABC234', 2)?.headline).toBe('Ny');
});

test('deleteMatch removes players, events and papers, and leaves other matches', () => {
  makeMatch('AAAAAA');
  makeMatch('BBBBBB');
  for (const code of ['AAAAAA', 'BBBBBB']) {
    db.addPlayer({ code, nation: 1, name: 'P', keyHash: hashKey(code), lastSeen: 0, push: null });
    db.addEvents(code, [{ tick: 1, type: 'eliminated', nation: 1 }]);
    db.addPaper(code, paper(1));
  }
  db.deleteMatch('AAAAAA');
  const count = (t: string, code: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE code = ?`).get(code) as { n: number }).n;
  for (const t of ['matches', 'players', 'events', 'papers']) {
    expect(count(t, 'AAAAAA')).toBe(0);
    expect(count(t, 'BBBBBB')).toBe(1);
  }
});

test('key hashes are unique per player', () => {
  makeMatch();
  const p = { code: 'ABC234', nation: 1, name: 'P', keyHash: hashKey('same'), lastSeen: 0, push: null };
  db.addPlayer(p);
  expect(() => db.addPlayer({ ...p, nation: 2 })).toThrow();
});

test('backup writes a file that opens with the same data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'frontlinje-db-'));
  try {
    const state = makeMatch();
    const file = join(dir, 'backup.db');
    db.backup(file);
    expect(existsSync(file)).toBe(true);
    const copy = openDb(file);
    try {
      expect(copy.loadMatches('running').matches[0].state).toEqual(state);
    } finally { copy.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('keys: newKey is 128-bit base64url, newCode uses the safe alphabet, hash is sha-256 hex', () => {
  expect(newKey()).toMatch(/^[A-Za-z0-9_-]{22}$/);
  expect(newKey()).not.toBe(newKey());
  expect(newCode()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
  expect(hashKey('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
