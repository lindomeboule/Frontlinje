// Only one server at a time may play the games. When a new version starts while the old one still runs, the new one asks for the
// games and waits; the old one saves, lets go of them and stays silent. A server that is gone without a word is waited for a few seconds only.
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

const SCHEMA = 'CREATE TABLE IF NOT EXISTS holder (one INTEGER PRIMARY KEY CHECK (one = 1), id TEXT NOT NULL, beat INTEGER NOT NULL, wanted TEXT)';
/** how often the holder says that it is alive, and looks whether another wants the games */
export const BEAT_MS = 500;
/** silent for this long, the holder is gone: longer than the slowest step of all games */
export const GONE_MS = 8000;
/** the longest wait for one that is alive but does not let go */
export const WAIT_MS = 25_000;

interface Row { id: string; beat: number; wanted: string | null }
export interface Clock { now(): number; sleep(ms: number): Promise<void> }
const realClock: Clock = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

export class Holder {
  private timer: NodeJS.Timeout | null = null;
  private constructor(private readonly raw: DatabaseSync, readonly id: string, private readonly clock: Clock) {}

  /** waits until the games are free, and takes them */
  static async take(raw: DatabaseSync, clock: Clock = realClock, onWait: () => void = () => {}): Promise<Holder> {
    raw.exec(SCHEMA);
    const id = randomUUID(), start = clock.now();
    for (let waited = false; ; ) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const now = clock.now(), row = raw.prepare('SELECT id, beat, wanted FROM holder').get() as unknown as Row | undefined;
        const free = !row || now - row.beat >= GONE_MS || now - start >= WAIT_MS;
        if (free) raw.prepare('INSERT OR REPLACE INTO holder (one, id, beat, wanted) VALUES (1, ?, ?, NULL)').run(id, now);
        else raw.prepare('UPDATE holder SET wanted = ?').run(id);
        raw.exec('COMMIT');
        if (free) return new Holder(raw, id, clock);
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
      if (!waited) onWait();
      waited = true;
      await clock.sleep(200);
    }
  }

  /** whether the games are still this server's: asked before every write of a game */
  holds(): boolean {
    return (this.raw.prepare('SELECT id FROM holder').get() as unknown as Row | undefined)?.id === this.id;
  }

  /** one sign of life; false when another server wants the games, or has them already */
  beat(): boolean {
    this.raw.prepare('UPDATE holder SET beat = ? WHERE id = ?').run(this.clock.now(), this.id);
    const row = this.raw.prepare('SELECT id, wanted FROM holder').get() as unknown as Row | undefined;
    return row?.id === this.id && row.wanted === null;
  }

  /** beats until another server wants the games; then `letGo` is called, once */
  watch(letGo: () => void): void {
    this.timer = setInterval(() => {
      let mine = true;
      try {
        mine = this.beat();
      } catch (e) {
        console.error('Could not say that this server is alive', e);
      }
      if (mine) return;
      // the beating goes on while the games are saved, so that nobody takes them half way
      if (this.asked) return;
      this.asked = true;
      letGo();
    }, BEAT_MS);
  }
  private asked = false;

  release(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.raw.prepare('DELETE FROM holder WHERE id = ?').run(this.id);
  }
}
