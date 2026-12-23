// Keeps the letters players write to each other, who has blocked whom, and what has been reported. All of it goes with the game,
// except a reported letter, which is kept for a while so that somebody can look at it.
import type { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS letters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  sender INTEGER NOT NULL,
  receiver INTEGER NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL,
  opened INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS letters_sender ON letters (sender, id);
CREATE INDEX IF NOT EXISTS letters_receiver ON letters (receiver, id);
CREATE TABLE IF NOT EXISTS letter_blocks (
  code TEXT NOT NULL,
  player INTEGER NOT NULL,
  blocked INTEGER NOT NULL,
  PRIMARY KEY (player, blocked)
);
CREATE TABLE IF NOT EXISTS letter_reports (
  letter INTEGER PRIMARY KEY,
  code TEXT NOT NULL,
  sender INTEGER NOT NULL,
  receiver INTEGER NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL,
  reported INTEGER NOT NULL
);
`;
/** the latest letters a player gets when the game is opened */
const SENT_AT_START = 300;
export const REPORTS_KEPT_MS = 90 * 24 * 3600 * 1000;

export interface StoredLetter {
  id: number;
  sender: number;
  receiver: number;
  text: string;
  at: number;
  opened: boolean;
}
interface Row extends Omit<StoredLetter, 'opened'> { opened: number }
const toLetter = (r: Row): StoredLetter => ({ id: r.id, sender: r.sender, receiver: r.receiver, text: r.text, at: r.at, opened: r.opened === 1 });

export class Letters {
  constructor(private readonly raw: DatabaseSync) {
    raw.exec(SCHEMA);
  }

  /** `hidden`: the receiver has blocked the writer, who is not told; the letter never reaches anybody */
  add(code: string, sender: number, receiver: number, text: string, at: number): { letter: StoredLetter; hidden: boolean } {
    const hidden = this.blocked(receiver).includes(sender);
    const id = Number(this.raw.prepare('INSERT INTO letters (code, sender, receiver, text, at, hidden) VALUES (?, ?, ?, ?, ?, ?)').run(code, sender, receiver, text, at, hidden ? 1 : 0).lastInsertRowid);
    return { letter: { id, sender, receiver, text, at, opened: false }, hidden };
  }

  /** what a player has written and got, the oldest first */
  of(player: number): StoredLetter[] {
    const rows = this.raw.prepare('SELECT id, sender, receiver, text, at, opened FROM letters WHERE sender = ? OR (receiver = ? AND hidden = 0) ORDER BY id DESC LIMIT ?').all(player, player, SENT_AT_START) as unknown as Row[];
    return rows.reverse().map(toLetter);
  }

  open(player: number, sender: number): void {
    this.raw.prepare('UPDATE letters SET opened = 1 WHERE receiver = ? AND sender = ? AND opened = 0').run(player, sender);
  }

  blocked(player: number): number[] {
    return (this.raw.prepare('SELECT blocked FROM letter_blocks WHERE player = ?').all(player) as unknown as { blocked: number }[]).map((r) => r.blocked);
  }

  block(code: string, player: number, other: number, on: boolean): void {
    if (on) this.raw.prepare('INSERT OR IGNORE INTO letter_blocks (code, player, blocked) VALUES (?, ?, ?)').run(code, player, other);
    else this.raw.prepare('DELETE FROM letter_blocks WHERE player = ? AND blocked = ?').run(player, other);
  }

  /** a letter somebody got and finds wrong; false when it is not theirs to report, or is reported already */
  report(player: number, letter: number, at: number): boolean {
    return Number(this.raw.prepare('INSERT OR IGNORE INTO letter_reports (letter, code, sender, receiver, text, at, reported) SELECT id, code, sender, receiver, text, at, ? FROM letters WHERE id = ? AND receiver = ? AND hidden = 0').run(at, letter, player).changes) > 0;
  }

  /** the game is deleted: its letters go */
  dropGame(code: string): void {
    this.raw.prepare('DELETE FROM letter_blocks WHERE code = ?').run(code);
    this.raw.prepare('DELETE FROM letters WHERE code = ?').run(code);
  }

  dropOldReports(now: number): void {
    this.raw.prepare('DELETE FROM letter_reports WHERE reported < ?').run(now - REPORTS_KEPT_MS);
  }

  /** accounts are removed: what their players wrote goes, and what was written to them */
  forget(players: readonly number[]): void {
    for (const p of players) {
      this.raw.prepare('DELETE FROM letters WHERE sender = ? OR receiver = ?').run(p, p);
      this.raw.prepare('DELETE FROM letter_blocks WHERE player = ? OR blocked = ?').run(p, p);
    }
  }
}
