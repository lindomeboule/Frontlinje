import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGame } from '../../src/sim';
import type { GameEvent } from '../../src/sim/types';
import type { Newspaper } from '../../src/match/newspaper';
import { openDb, type Db } from '../../server/db';
import { hashKey, newCode, newKey } from '../../server/keys';

const paper = (day: number): Newspaper => ({
  day, headline: 'A quiet day across the world', news: [], wars: [], leaders: [], alliances: [], risers: [], fallers: [], richest: [], topIncome: [],
});

let db: Db;
beforeEach(() => { db = openDb(':memory:'); });
afterEach(() => { db.close(); });

const makeMatch = (code = 'ABC234') => {
  const state = createGame({ seed: 7, nations: 6 });
  db.createMatch({ code, name: 'Testworld', creator: 0, status: 'running', state, created: 1000, papersFrom: 1 });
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
  expect(matches[0]).toMatchObject({ code: 'ABC234', name: 'Testworld', creator: 0, status: 'running', created: 1000, ended: null, papersFrom: 1 });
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
  expect(db.playerByKeyHash(hashKey(key))).toEqual({ id, code: 'ABC234', nation: 2, name: 'Lisa', keyHash: hashKey(key), lastSeen: 10, lastSeenTick: null, push: null });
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
  expect(db.playersOf('ABC234')).toEqual([{ id, code: 'ABC234', nation: 4, name: 'Olle', keyHash: hashKey('k1'), lastSeen: 99, lastSeenTick: null, push: '{"endpoint":"x"}' }]);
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

test('touch with a tick keeps the tick of the last contact; without one it is left alone', () => {
  makeMatch();
  const id = db.addPlayer({ code: 'ABC234', nation: 1, name: 'Olle', keyHash: hashKey('k1'), lastSeen: 1, lastSeenTick: 4, push: null });
  expect(db.playersOf('ABC234')[0].lastSeenTick).toBe(4);
  db.touch(id, 50, 17);
  expect(db.playersOf('ABC234')[0]).toMatchObject({ lastSeen: 50, lastSeenTick: 17 });
  db.touch(id, 60);
  expect(db.playersOf('ABC234')[0]).toMatchObject({ lastSeen: 60, lastSeenTick: 17 });
});

test('an old database without last_seen_tick is migrated on open', () => {
  const dir = mkdtempSync(join(tmpdir(), 'frontlinje-db-'));
  try {
    const file = join(dir, 'old.db');
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE players (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, nation INTEGER NOT NULL, name TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE, last_seen INTEGER NOT NULL, push TEXT);
      INSERT INTO players (code, nation, name, key_hash, last_seen, push) VALUES ('ABC234', 3, 'Gammal', 'h', 5, NULL);`);
    old.close();
    const a = openDb(file);
    expect(a.playerByKeyHash('h')).toMatchObject({ name: 'Gammal', lastSeenTick: null });
    a.close();
    const b = openDb(file); // opening twice does not add the column twice
    expect(b.playerByKeyHash('h')).toMatchObject({ name: 'Gammal' });
    b.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a match from before the settings is private, takes the most there can be and has no pace of its own', () => {
  const dir = mkdtempSync(join(tmpdir(), 'frontlinje-db-'));
  try {
    const file = join(dir, 'old.db');
    makeMatch();
    db.backup(file);
    const old = new DatabaseSync(file);
    for (const c of ['step_ms', 'max_players', 'open']) old.exec(`ALTER TABLE matches DROP COLUMN ${c}`);
    old.close();
    for (let i = 0; i < 2; i++) {
      const a = openDb(file);
      expect(a.loadMatches('running').matches[0].settings).toEqual({ stepMs: null, maxPlayers: 60, open: false });
      a.close();
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('saveStep stores the state and the step events together', () => {
  const state = makeMatch();
  state.tick = 77;
  db.saveStep('ABC234', state, [{ tick: 76, type: 'eliminated', nation: 2 }]);
  expect(db.loadMatches('running').matches[0].state.tick).toBe(77);
  expect(db.eventsSince('ABC234', 0)).toEqual([{ tick: 76, type: 'eliminated', nation: 2 }]);
  // a failing write leaves both untouched
  const bad = { ...state, tick: 78, events: [] };
  expect(() => db.saveStep('ABC234', bad, [{ tick: 77, type: 'eliminated', nation: 3 }, { get tick(): number { throw new Error('boom'); } } as unknown as GameEvent])).toThrow();
  expect(db.loadMatches('running').matches[0].state.tick).toBe(77);
  expect(db.eventsSince('ABC234', 0)).toHaveLength(1);
});

test('finished matches are listed by when they ended, and can be loaded', () => {
  makeMatch('AAAAAA');
  makeMatch('BBBBBB');
  makeMatch('CCCCCC');
  db.setStatus('AAAAAA', 'finished', 100);
  db.setStatus('BBBBBB', 'finished', 300);
  expect(db.endedBefore(200)).toEqual(['AAAAAA']);
  expect(db.endedBefore(301)).toEqual(['AAAAAA', 'BBBBBB']);
  expect(db.loadMatches('finished').matches.map((m) => m.code)).toEqual(['AAAAAA', 'BBBBBB']);
});

test('transaction rolls back everything on an error', () => {
  makeMatch();
  expect(() => db.transaction(() => {
    db.addPlayer({ code: 'ABC234', nation: 1, name: 'P', keyHash: 'x', lastSeen: 0, push: null });
    throw new Error('stop');
  })).toThrow('stop');
  expect(db.playersOf('ABC234')).toEqual([]);
});
