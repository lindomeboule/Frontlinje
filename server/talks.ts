// Keeps what allies say to each other all together, who it was said to, who has read it and what has been reported. It goes with the
// game, except a reported message, which is kept as long as a reported letter.
import type { DatabaseSync } from 'node:sqlite';
import type { ProvinceId } from '../src/sim/types';
import type { SignKind } from '../src/match/talk';
import { REPORTS_KEPT_MS } from './letters';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS talks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  sender INTEGER NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL,
  province INTEGER,
  kind TEXT,
  until INTEGER
);
CREATE INDEX IF NOT EXISTS talks_code ON talks (code, id);
CREATE INDEX IF NOT EXISTS talks_sender ON talks (sender, id);
CREATE TABLE IF NOT EXISTS talk_readers (
  talk INTEGER NOT NULL,
  player INTEGER NOT NULL,
  opened INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (talk, player)
);
CREATE INDEX IF NOT EXISTS talk_readers_player ON talk_readers (player, talk);
CREATE TABLE IF NOT EXISTS talk_reports (
  talk INTEGER PRIMARY KEY,
  code TEXT NOT NULL,
  sender INTEGER NOT NULL,
  receiver INTEGER NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL,
  reported INTEGER NOT NULL
);
`;
/** the latest messages a player gets when the game is opened */
const SENT_AT_START = 300;

export interface StoredTalk {
  id: number;
  sender: number;
  /** the players it was written to, those who hear nothing of the sender among them: the sender is not told */
  readers: number[];
  text: string;
  at: number;
  sign?: { province: ProvinceId; kind: SignKind; until: number };
}
interface Row { id: number; sender: number; text: string; at: number; province: number | null; kind: string | null; until: number | null }

export class Talks {
  constructor(private readonly raw: DatabaseSync) {
    raw.exec(SCHEMA);
  }

  private full(r: Row): StoredTalk {
    const readers = (this.raw.prepare('SELECT player FROM talk_readers WHERE talk = ? ORDER BY player').all(r.id) as unknown as { player: number }[]).map((x) => x.player);
    return { id: r.id, sender: r.sender, readers, text: r.text, at: r.at, ...(r.province !== null ? { sign: { province: r.province, kind: r.kind as SignKind, until: r.until ?? 0 } } : {}) };
  }

  /** `deaf`: those of the readers who have blocked the sender; it never reaches them */
  add(code: string, sender: number, readers: readonly number[], deaf: readonly number[], text: string, at: number, sign?: StoredTalk['sign']): StoredTalk {
    this.raw.exec('BEGIN');
    try {
      const id = Number(this.raw.prepare('INSERT INTO talks (code, sender, text, at, province, kind, until) VALUES (?, ?, ?, ?, ?, ?, ?)').run(code, sender, text, at, sign?.province ?? null, sign?.kind ?? null, sign?.until ?? null).lastInsertRowid);
      const row = this.raw.prepare('INSERT INTO talk_readers (talk, player, hidden) VALUES (?, ?, ?)');
      for (const p of readers) row.run(id, p, deaf.includes(p) ? 1 : 0);
      this.raw.exec('COMMIT');
      return { id, sender, readers: [...readers].sort((a, b) => a - b), text, at, ...(sign ? { sign } : {}) };
    } catch (e) {
      this.raw.exec('ROLLBACK');
      throw e;
    }
  }

  /** what a player has said and heard, the oldest first, with whether each has been read (null: its own) */
  of(player: number): { talk: StoredTalk; opened: boolean | null }[] {
    const rows = this.raw.prepare(`SELECT t.id, t.sender, t.text, t.at, t.province, t.kind, t.until, r.opened FROM talks t LEFT JOIN talk_readers r ON r.talk = t.id AND r.player = ?
      WHERE t.sender = ? OR (r.player IS NOT NULL AND r.hidden = 0) ORDER BY t.id DESC LIMIT ?`).all(player, player, SENT_AT_START) as unknown as (Row & { opened: number | null })[];
    return rows.reverse().map((r) => ({ talk: this.full(r), opened: r.sender === player ? null : r.opened === 1 }));
  }

  /** those a message has reached */
  heardBy(talk: number): number[] {
    return (this.raw.prepare('SELECT player FROM talk_readers WHERE talk = ? AND hidden = 0').all(talk) as unknown as { player: number }[]).map((r) => r.player);
  }

  hasOpened(talk: number, player: number): boolean {
    return this.raw.prepare('SELECT 1 FROM talk_readers WHERE talk = ? AND player = ? AND opened = 1').get(talk, player) !== undefined;
  }

  open(player: number, ids: readonly number[]): void {
    const q = this.raw.prepare('UPDATE talk_readers SET opened = 1 WHERE player = ? AND talk = ? AND opened = 0');
    for (const id of ids) q.run(player, id);
  }

  /** Takes down the player's own standing signs: the one named, or all in a province. What was taken down. */
  takeDown(player: number, which: { id: number } | { province: number }): StoredTalk[] {
    const rows = ('id' in which
      ? this.raw.prepare('SELECT * FROM talks WHERE sender = ? AND id = ? AND until > 0').all(player, which.id)
      : this.raw.prepare('SELECT * FROM talks WHERE sender = ? AND province = ? AND until > 0').all(player, which.province)) as unknown as Row[];
    for (const r of rows) this.raw.prepare('UPDATE talks SET until = 0 WHERE id = ?').run(r.id);
    return rows.map((r) => this.full({ ...r, until: 0 }));
  }

  /** a message somebody heard and finds wrong; false when it is not theirs to report, or is reported already */
  report(player: number, talk: number, at: number): boolean {
    return Number(this.raw.prepare(`INSERT OR IGNORE INTO talk_reports (talk, code, sender, receiver, text, at, reported)
      SELECT t.id, t.code, t.sender, r.player, t.text, t.at, ? FROM talks t JOIN talk_readers r ON r.talk = t.id WHERE t.id = ? AND r.player = ? AND r.hidden = 0`).run(at, talk, player).changes) > 0;
  }

  dropGame(code: string): void {
    this.raw.prepare('DELETE FROM talk_readers WHERE talk IN (SELECT id FROM talks WHERE code = ?)').run(code);
    this.raw.prepare('DELETE FROM talks WHERE code = ?').run(code);
  }

  dropOldReports(now: number): void {
    this.raw.prepare('DELETE FROM talk_reports WHERE reported < ?').run(now - REPORTS_KEPT_MS);
  }

  /** accounts are removed: what their players said goes, and that they heard anything */
  forget(players: readonly number[]): void {
    for (const p of players) {
      this.raw.prepare('DELETE FROM talk_readers WHERE player = ? OR talk IN (SELECT id FROM talks WHERE sender = ?)').run(p, p);
      this.raw.prepare('DELETE FROM talks WHERE sender = ?').run(p);
    }
  }
}
