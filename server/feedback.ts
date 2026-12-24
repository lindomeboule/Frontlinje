// Keeps what players tell us about the game, for half a year, and lets the owner of the site read it with a password of its own.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { oneLine, type Feedback, type StoredFeedback } from '../src/match/feedback';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  account INTEGER,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  place TEXT NOT NULL,
  screen TEXT NOT NULL,
  browser TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_account ON feedback (account);
`;
export const FEEDBACK_KEPT_MS = 180 * 24 * 3600 * 1000;
/** most messages kept: whoever floods the server only pushes out the oldest */
export const FEEDBACK_MOST = 5000;
/** most sent to the owner's page */
const SHOWN = 300;
/** a shorter password is not taken: the page is then switched off */
export const OWNER_KEY_MIN = 12;

const digest = (s: string): Buffer => createHash('sha256').update(s).digest();
/** whether `given` is the owner's password; never when none long enough has been set */
export const ownerKeyOk = (key: string | null | undefined, given: unknown): boolean => !!key && key.length >= OWNER_KEY_MIN && typeof given === 'string' && given.length <= 200 && timingSafeEqual(digest(key), digest(given));

export class FeedbackBox {
  constructor(private readonly raw: DatabaseSync) {
    raw.exec(SCHEMA);
  }

  add(f: Feedback, account: number | null, browser: unknown, at: number): number {
    const id = Number(this.raw.prepare('INSERT INTO feedback (at, account, kind, text, place, screen, browser) VALUES (?, ?, ?, ?, ?, ?, ?)').run(at, account, f.kind, f.text, f.place, f.screen, oneLine(browser, 200)).lastInsertRowid);
    this.raw.prepare('DELETE FROM feedback WHERE id <= ?').run(id - FEEDBACK_MOST);
    return id;
  }

  /** the newest first */
  list(): StoredFeedback[] {
    return this.raw.prepare('SELECT f.id, f.at, f.kind, f.text, f.place, f.screen, f.browser, a.name FROM feedback f LEFT JOIN accounts a ON a.id = f.account ORDER BY f.id DESC LIMIT ?').all(SHOWN) as unknown as StoredFeedback[];
  }

  remove(id: number): boolean {
    return Number(this.raw.prepare('DELETE FROM feedback WHERE id = ?').run(id).changes) > 0;
  }

  /** the account is deleted, and what it has written with it */
  forget(account: number): void {
    this.raw.prepare('DELETE FROM feedback WHERE account = ?').run(account);
  }

  dropOld(now: number): void {
    this.raw.prepare('DELETE FROM feedback WHERE at < ?').run(now - FEEDBACK_KEPT_MS);
  }
}
