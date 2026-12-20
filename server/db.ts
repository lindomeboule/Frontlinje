import { DatabaseSync } from 'node:sqlite';
import { deserialize, serialize } from '../src/app/save';
import type { Newspaper } from '../src/match/newspaper';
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
}

export type NewMatch = Omit<StoredMatch, 'ended'>;

export interface StoredPlayer {
  id: number;
  code: string;
  nation: number;
  name: string;
  /** SHA-256 hex of the player key; the raw key is never stored */
  keyHash: string;
  lastSeen: number;
  /** JSON of a push subscription, or null */
  push: string | null;
}

export type NewPlayer = Omit<StoredPlayer, 'id'>;

export interface Db {
  /** the underlying connection, for tests */
  raw: DatabaseSync;
  createMatch(m: NewMatch): void;
  saveState(code: string, state: GameState): void;
  /**
   * Matches with the given status. A match whose saved state is damaged is
   * left out of `matches` and its code is listed in `skipped` - never thrown.
   */
  loadMatches(status: 'waiting' | 'running'): { matches: StoredMatch[]; skipped: string[] };
  setStatus(code: string, status: MatchStatus, ended?: number): void;
  addPlayer(p: NewPlayer): number;
  playerByKeyHash(hash: string): StoredPlayer | null;
  playersOf(code: string): StoredPlayer[];
  touch(playerId: number, now: number): void;
  setPush(playerId: number, json: string | null): void;
  setNation(playerId: number, nation: number): void;
  addEvents(code: string, events: GameEvent[]): void;
  /** events with tick strictly greater than `tick`, oldest first */
  eventsSince(code: string, tick: number): GameEvent[];
  addPaper(code: string, paper: Newspaper): void;
  paper(code: string, day: number): Newspaper | null;
  deleteMatch(code: string): void;
  /** consistent copy of the whole database via VACUUM INTO; the target must not exist */
  backup(toPath: string): void;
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
  papers_from INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  nation INTEGER NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  last_seen INTEGER NOT NULL,
  push TEXT
);
CREATE INDEX IF NOT EXISTS players_code ON players (code);
CREATE TABLE IF NOT EXISTS events (
  code TEXT NOT NULL,
  tick INTEGER NOT NULL,
  json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_code_tick ON events (code, tick);
CREATE TABLE IF NOT EXISTS papers (
  code TEXT NOT NULL,
  day INTEGER NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (code, day)
);
`;

interface MatchRow { code: string; name: string; creator: number; status: MatchStatus; state: string; created: number; ended: number | null; papers_from: number }
interface PlayerRow { id: number; code: string; nation: number; name: string; key_hash: string; last_seen: number; push: string | null }

const toPlayer = (r: PlayerRow): StoredPlayer => ({
  id: r.id, code: r.code, nation: r.nation, name: r.name, keyHash: r.key_hash, lastSeen: r.last_seen, push: r.push,
});

export function openDb(path: string): Db {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  raw.exec(SCHEMA);

  const q = {
    createMatch: raw.prepare('INSERT INTO matches (code, name, creator, status, state, created, ended, papers_from) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)'),
    saveState: raw.prepare('UPDATE matches SET state = ? WHERE code = ?'),
    byStatus: raw.prepare('SELECT * FROM matches WHERE status = ? ORDER BY created, code'),
    setStatus: raw.prepare('UPDATE matches SET status = ?, ended = ? WHERE code = ?'),
    addPlayer: raw.prepare('INSERT INTO players (code, nation, name, key_hash, last_seen, push) VALUES (?, ?, ?, ?, ?, ?)'),
    byHash: raw.prepare('SELECT * FROM players WHERE key_hash = ?'),
    playersOf: raw.prepare('SELECT * FROM players WHERE code = ? ORDER BY id'),
    touch: raw.prepare('UPDATE players SET last_seen = ? WHERE id = ?'),
    setPush: raw.prepare('UPDATE players SET push = ? WHERE id = ?'),
    setNation: raw.prepare('UPDATE players SET nation = ? WHERE id = ?'),
    addEvent: raw.prepare('INSERT INTO events (code, tick, json) VALUES (?, ?, ?)'),
    eventsSince: raw.prepare('SELECT json FROM events WHERE code = ? AND tick > ? ORDER BY tick, rowid'),
    addPaper: raw.prepare('INSERT OR REPLACE INTO papers (code, day, json) VALUES (?, ?, ?)'),
    paper: raw.prepare('SELECT json FROM papers WHERE code = ? AND day = ?'),
  };

  const inTransaction = (fn: () => void): void => {
    raw.exec('BEGIN');
    try {
      fn();
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    }
  };

  return {
    raw,
    createMatch(m) {
      q.createMatch.run(m.code, m.name, m.creator, m.status, serialize(m.state), m.created, m.papersFrom);
    },
    saveState(code, state) {
      q.saveState.run(serialize(state), code);
    },
    loadMatches(status) {
      const matches: StoredMatch[] = [];
      const skipped: string[] = [];
      for (const r of q.byStatus.all(status) as unknown as MatchRow[]) {
        try {
          matches.push({
            code: r.code, name: r.name, creator: r.creator, status: r.status, state: deserialize(r.state),
            created: r.created, ended: r.ended, papersFrom: r.papers_from,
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
    addPlayer(p) {
      return Number(q.addPlayer.run(p.code, p.nation, p.name, p.keyHash, p.lastSeen, p.push).lastInsertRowid);
    },
    playerByKeyHash(hash) {
      const r = q.byHash.get(hash) as unknown as PlayerRow | undefined;
      return r ? toPlayer(r) : null;
    },
    playersOf(code) {
      return (q.playersOf.all(code) as unknown as PlayerRow[]).map(toPlayer);
    },
    touch(playerId, now) {
      q.touch.run(now, playerId);
    },
    setPush(playerId, json) {
      q.setPush.run(json, playerId);
    },
    setNation(playerId, nation) {
      q.setNation.run(nation, playerId);
    },
    addEvents(code, events) {
      inTransaction(() => {
        for (const e of events) q.addEvent.run(code, e.tick, JSON.stringify(e));
      });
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
    deleteMatch(code) {
      inTransaction(() => {
        raw.prepare('DELETE FROM events WHERE code = ?').run(code);
        raw.prepare('DELETE FROM papers WHERE code = ?').run(code);
        raw.prepare('DELETE FROM players WHERE code = ?').run(code);
        raw.prepare('DELETE FROM matches WHERE code = ?').run(code);
      });
    },
    backup(toPath) {
      raw.prepare('VACUUM INTO ?').run(toPath);
    },
    close() {
      raw.close();
    },
  };
}
