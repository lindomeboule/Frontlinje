import { DatabaseSync } from 'node:sqlite';
import { deserializeStored, serialize } from '../src/app/save';
import type { Newspaper } from '../src/match/newspaper';
import { DEFAULT_SETTINGS, type MatchSettings } from '../src/match/settings';
import type { GameEvent, GameState } from '../src/sim/types';

export type MatchStatus = 'waiting' | 'running' | 'finished';

export interface StoredMatch {
  code: string;
  name: string;
  creator: number;
  status: MatchStatus;
  state: GameState;
  created: number;
  /** null while the match is not finished */
  ended: number | null;
  /** first game day that has a newspaper */
  papersFrom: number;
  settings: MatchSettings;
  /** when a match of the server's own starts by itself, epoch ms; null or absent when that is not decided */
  startsAt?: number | null;
}

export type NewMatch = Omit<StoredMatch, 'ended' | 'settings'> & { settings?: MatchSettings };

export interface StoredPlayer {
  id: number;
  code: string;
  nation: number;
  name: string;
  /** SHA-256 hex of the player key; the raw key is never stored */
  keyHash: string;
  lastSeen: number;
  /** the game tick of the last contact, null if never recorded */
  lastSeenTick: number | null;
  /** JSON of a push subscription, or null */
  push: string | null;
}

export type NewPlayer = Omit<StoredPlayer, 'id' | 'lastSeenTick'> & { lastSeenTick?: number | null };

export interface Db {
  /** the underlying connection, for tests */
  raw: DatabaseSync;
  createMatch(m: NewMatch): void;
  saveState(code: string, state: GameState): void;
  /** when a match of the server's own starts by itself */
  setStartsAt(code: string, at: number): void;
  /** the state after a step and that step's events, in one transaction */
  saveStep(code: string, state: GameState, events: GameEvent[]): void;
  /** runs `fn` in a transaction; an error rolls everything back and is rethrown */
  transaction(fn: () => void): void;
  /**
   * Matches with the given status. A match whose saved state is damaged is
   * left out of `matches` and its code is listed in `skipped` - never thrown.
   */
  loadMatches(status: MatchStatus): { matches: StoredMatch[]; skipped: string[] };
  setStatus(code: string, status: MatchStatus, ended?: number): void;
  /** codes of finished matches that ended before `time` (epoch ms) */
  endedBefore(time: number): string[];
  /** codes of matches still waiting that were created before `time` (epoch ms) */
  waitingCreatedBefore(time: number): string[];
  addPlayer(p: NewPlayer): number;
  playerByKeyHash(hash: string): StoredPlayer | null;
  playersOf(code: string): StoredPlayer[];
  /** records a contact at `now`; with a tick, also the game tick of that contact */
  touch(playerId: number, now: number, tick?: number): void;
  setPush(playerId: number, json: string | null): void;
  setNation(playerId: number, nation: number): void;
  addEvents(code: string, events: GameEvent[]): void;
  /** events with tick strictly greater than `tick`, oldest first */
  eventsSince(code: string, tick: number): GameEvent[];
  addPaper(code: string, paper: Newspaper): void;
  paper(code: string, day: number): Newspaper | null;
  /** deletes a match; its players' key hashes are kept a year so an old link can be told the match is gone */
  deleteMatch(code: string, at?: number): void;
  /** whether a key hash belonged to a player of a deleted match */
  isGoneKey(hash: string): boolean;
  /** consistent copy of the whole database via VACUUM INTO; the target must not exist */
  backup(toPath: string): void;
  /** asked before a game is written: when it says no the write is refused, since another server has the games */
  guard: (() => boolean) | null;
  close(): void;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS matches (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  creator INTEGER NOT NULL,
  status TEXT NOT NULL,
  state TEXT NOT NULL,
  created INTEGER NOT NULL,
  ended INTEGER,
  papers_from INTEGER NOT NULL,
  step_ms INTEGER,
  max_players INTEGER,
  open INTEGER,
  fair INTEGER,
  starts_at INTEGER
);
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  nation INTEGER NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  last_seen INTEGER NOT NULL,
  push TEXT,
  last_seen_tick INTEGER
);
CREATE INDEX IF NOT EXISTS players_code ON players (code);
CREATE TABLE IF NOT EXISTS events (
  code TEXT NOT NULL,
  tick INTEGER NOT NULL,
  json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_code_tick ON events (code, tick);
CREATE TABLE IF NOT EXISTS gone_keys (
  key_hash TEXT PRIMARY KEY,
  deleted INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS extra_keys (
  key_hash TEXT PRIMARY KEY,
  player INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS papers (
  code TEXT NOT NULL,
  day INTEGER NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (code, day)
);
`;

/** how long the key hashes of a deleted match's players are kept */
const GONE_KEYS_MS = 365 * 24 * 3600 * 1000;

interface MatchRow { code: string; name: string; creator: number; status: MatchStatus; state: string; created: number; ended: number | null; papers_from: number; step_ms: number | null; max_players: number | null; open: number | null; fair: number | null; starts_at: number | null }
interface PlayerRow { id: number; code: string; nation: number; name: string; key_hash: string; last_seen: number; push: string | null; last_seen_tick: number | null }

const toPlayer = (r: PlayerRow): StoredPlayer => ({
  id: r.id, code: r.code, nation: r.nation, name: r.name, keyHash: r.key_hash, lastSeen: r.last_seen, lastSeenTick: r.last_seen_tick, push: r.push,
});

/** columns added after the first version; added to an older file on open */
function migrate(raw: DatabaseSync): void {
  const columns = (table: string) => (raw.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[]).map((c) => c.name);
  if (!columns('players').includes('last_seen_tick')) raw.exec('ALTER TABLE players ADD COLUMN last_seen_tick INTEGER');
  // null in all three: a match from before the settings, private and at the server's own pace
  const has = columns('matches');
  for (const c of ['step_ms', 'max_players', 'open', 'fair', 'starts_at']) if (!has.includes(c)) raw.exec(`ALTER TABLE matches ADD COLUMN ${c} INTEGER`);
}

export function openDb(path: string): Db {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  raw.exec(SCHEMA);
  migrate(raw);

  const q = {
    createMatch: raw.prepare('INSERT INTO matches (code, name, creator, status, state, created, ended, papers_from, step_ms, max_players, open, fair) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)'),
    saveState: raw.prepare('UPDATE matches SET state = ? WHERE code = ?'),
    byStatus: raw.prepare('SELECT * FROM matches WHERE status = ? ORDER BY created, code'),
    setStatus: raw.prepare('UPDATE matches SET status = ?, ended = ? WHERE code = ?'),
    endedBefore: raw.prepare("SELECT code FROM matches WHERE status = 'finished' AND ended IS NOT NULL AND ended < ? ORDER BY ended, code"),
    waitingBefore: raw.prepare("SELECT code FROM matches WHERE status = 'waiting' AND created < ? AND starts_at IS NULL ORDER BY created, code"),
    setStartsAt: raw.prepare('UPDATE matches SET starts_at = ? WHERE code = ?'),
    addPlayer: raw.prepare('INSERT INTO players (code, nation, name, key_hash, last_seen, push, last_seen_tick) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    byHash: raw.prepare('SELECT * FROM players WHERE key_hash = ? OR id = (SELECT player FROM extra_keys WHERE key_hash = ?)'),
    playersOf: raw.prepare('SELECT * FROM players WHERE code = ? ORDER BY id'),
    touch: raw.prepare('UPDATE players SET last_seen = ?, last_seen_tick = COALESCE(?, last_seen_tick) WHERE id = ?'),
    setPush: raw.prepare('UPDATE players SET push = ? WHERE id = ?'),
    setNation: raw.prepare('UPDATE players SET nation = ? WHERE id = ?'),
    addEvent: raw.prepare('INSERT INTO events (code, tick, json) VALUES (?, ?, ?)'),
    eventsSince: raw.prepare('SELECT json FROM events WHERE code = ? AND tick > ? ORDER BY tick, rowid'),
    addPaper: raw.prepare('INSERT OR REPLACE INTO papers (code, day, json) VALUES (?, ?, ?)'),
    paper: raw.prepare('SELECT json FROM papers WHERE code = ? AND day = ?'),
  };

  let depth = 0;
  /** nests: only the outermost call begins and commits */
  const inTransaction = (fn: () => void): void => {
    if (depth > 0) {
      depth++;
      try {
        fn();
      } finally {
        depth--;
      }
      return;
    }
    raw.exec('BEGIN');
    depth = 1;
    try {
      fn();
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    } finally {
      depth = 0;
    }
  };

  const addEvents = (code: string, events: GameEvent[]): void => {
    for (const e of events) q.addEvent.run(code, e.tick, JSON.stringify(e));
  };

  const mayWrite = (): void => {
    if (db.guard && !db.guard()) throw new Error('Another server has the games now');
  };
  const db: Db = {
    raw,
    guard: null,
    createMatch(m) {
      const s = m.settings ?? DEFAULT_SETTINGS;
      q.createMatch.run(m.code, m.name, m.creator, m.status, serialize(m.state), m.created, m.papersFrom, s.stepMs, s.maxPlayers, s.open ? 1 : 0, s.fair ? 1 : 0);
    },
    saveState(code, state) {
      const text = serialize(state);
      inTransaction(() => {
        mayWrite();
        q.saveState.run(text, code);
      });
    },
    saveStep(code, state, events) {
      const text = serialize(state);
      inTransaction(() => {
        mayWrite();
        q.saveState.run(text, code);
        addEvents(code, events);
      });
    },
    transaction(fn) {
      inTransaction(fn);
    },
    loadMatches(status) {
      const matches: StoredMatch[] = [];
      const skipped: string[] = [];
      for (const r of q.byStatus.all(status) as unknown as MatchRow[]) {
        try {
          matches.push({
            code: r.code, name: r.name, creator: r.creator, status: r.status, state: deserializeStored(r.state),
            created: r.created, ended: r.ended, papersFrom: r.papers_from, startsAt: r.starts_at,
            settings: { stepMs: r.step_ms, maxPlayers: r.max_players ?? DEFAULT_SETTINGS.maxPlayers, open: r.open === 1, ...(r.fair === 1 ? { fair: true as const } : {}) },
          });
        } catch {
          skipped.push(r.code);
        }
      }
      return { matches, skipped };
    },
    setStatus(code, status, ended) {
      q.setStatus.run(status, ended ?? null, code);
    },
    setStartsAt(code, at) {
      q.setStartsAt.run(at, code);
    },
    waitingCreatedBefore(time) {
      return (q.waitingBefore.all(time) as unknown as { code: string }[]).map((r) => r.code);
    },
    endedBefore(time) {
      return (q.endedBefore.all(time) as unknown as { code: string }[]).map((r) => r.code);
    },
    addPlayer(p) {
      return Number(q.addPlayer.run(p.code, p.nation, p.name, p.keyHash, p.lastSeen, p.push, p.lastSeenTick ?? null).lastInsertRowid);
    },
    playerByKeyHash(hash) {
      const r = q.byHash.get(hash, hash) as unknown as PlayerRow | undefined;
      return r ? toPlayer(r) : null;
    },
    playersOf(code) {
      return (q.playersOf.all(code) as unknown as PlayerRow[]).map(toPlayer);
    },
    touch(playerId, now, tick) {
      q.touch.run(now, tick ?? null, playerId);
    },
    setPush(playerId, json) {
      q.setPush.run(json, playerId);
    },
    setNation(playerId, nation) {
      q.setNation.run(nation, playerId);
    },
    addEvents(code, events) {
      inTransaction(() => addEvents(code, events));
    },
    eventsSince(code, tick) {
      return (q.eventsSince.all(code, tick) as unknown as { json: string }[]).map((r) => JSON.parse(r.json) as GameEvent);
    },
    addPaper(code, paper) {
      q.addPaper.run(code, paper.day, JSON.stringify(paper));
    },
    paper(code, day) {
      const r = q.paper.get(code, day) as unknown as { json: string } | undefined;
      return r ? (JSON.parse(r.json) as Newspaper) : null;
    },
    deleteMatch(code, at = Date.now()) {
      inTransaction(() => {
        raw.prepare('DELETE FROM gone_keys WHERE deleted < ?').run(at - GONE_KEYS_MS);
        raw.prepare('INSERT OR REPLACE INTO gone_keys (key_hash, deleted) SELECT key_hash, ? FROM players WHERE code = ?').run(at, code);
        raw.prepare('DELETE FROM events WHERE code = ?').run(code);
        raw.prepare('DELETE FROM papers WHERE code = ?').run(code);
        raw.prepare('INSERT OR REPLACE INTO gone_keys (key_hash, deleted) SELECT key_hash, ? FROM extra_keys WHERE player IN (SELECT id FROM players WHERE code = ?)').run(at, code);
        raw.prepare('DELETE FROM extra_keys WHERE player IN (SELECT id FROM players WHERE code = ?)').run(code);
        raw.prepare('DELETE FROM players WHERE code = ?').run(code);
        raw.prepare('DELETE FROM matches WHERE code = ?').run(code);
      });
    },
    isGoneKey(hash) {
      return raw.prepare('SELECT 1 FROM gone_keys WHERE key_hash = ?').get(hash) !== undefined;
    },
    backup(toPath) {
      raw.prepare('VACUUM INTO ?').run(toPath);
    },
    close() {
      raw.close();
    },
  };
  return db;
}
