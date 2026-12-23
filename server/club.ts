// Memberships and medals: what an account has earned by playing, what it has bought for it, and the friends it has brought.
// Every medal is a line of its own that can be written only once, so nothing is paid twice after a restart.
import { randomInt } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { BEST_SHARE, FRIEND, MEDALS, RANKED_DAYS, RANKED_PLAYERS, TIER_DAYS, TIER_NAME, TIER_PRICE, TIERS, type EarnedTier, type Standing, type Tier } from '../src/match/tiers';

import { readLook, type Look } from '../src/sim/looks';

const DAY = 24 * 3600 * 1000;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS medals (
  account INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  amount INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (account, kind, ref)
);
CREATE TABLE IF NOT EXISTS members (
  account INTEGER NOT NULL,
  tier TEXT NOT NULL,
  until INTEGER NOT NULL,
  PRIMARY KEY (account, tier)
);
CREATE TABLE IF NOT EXISTS looks (
  account INTEGER PRIMARY KEY,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plays (
  account INTEGER NOT NULL,
  code TEXT NOT NULL,
  day INTEGER NOT NULL,
  PRIMARY KEY (account, code, day)
);
CREATE TABLE IF NOT EXISTS invite_codes (
  code TEXT PRIMARY KEY,
  account INTEGER NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS friends (
  friend INTEGER PRIMARY KEY,
  inviter INTEGER NOT NULL,
  joined INTEGER,
  silver INTEGER
);
CREATE INDEX IF NOT EXISTS friends_inviter ON friends (inviter);
`;
/** letters and digits that cannot be mistaken for each other */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE = /^[A-Z2-9]{8}$/;

/** one who took part in a game that has ended */
export interface Finisher {
  account: number;
  points: number;
  alive: boolean;
  won: boolean;
}

export class Club {
  constructor(private readonly raw: DatabaseSync, private readonly now: () => number) {
    raw.exec(SCHEMA);
  }

  private one<T>(sql: string, ...args: (string | number)[]): T | undefined {
    return this.raw.prepare(sql).get(...args) as unknown as T | undefined;
  }
  private run(sql: string, ...args: (string | number)[]): number {
    return Number(this.raw.prepare(sql).run(...args).changes);
  }

  medals(account: number): number {
    return this.one<{ n: number | null }>('SELECT SUM(amount) AS n FROM medals WHERE account = ?', account)?.n ?? 0;
  }

  /** what a game gave when it ended */
  medalsFrom(account: number, code: string): number {
    return this.one<{ n: number | null }>("SELECT SUM(amount) AS n FROM medals WHERE account = ? AND ref = ? AND kind IN ('win', 'top')", account, code)?.n ?? 0;
  }

  /** the highest membership that has not run out */
  tier(account: number): { tier: Tier; until: number | null } {
    const rows = this.raw.prepare('SELECT tier, until FROM members WHERE account = ? AND until > ?').all(account, this.now()) as unknown as { tier: Tier; until: number }[];
    let best: { tier: Tier; until: number | null } = { tier: 'free', until: null };
    for (const r of rows) if (TIERS.indexOf(r.tier) > TIERS.indexOf(best.tier)) best = r;
    return { tier: best.tier, until: best.until };
  }

  standing(account: number): Standing {
    return { ...this.tier(account), medals: this.medals(account), invite: this.inviteCode(account), look: this.look(account) };
  }

  look(account: number): Look {
    const r = this.one<{ json: string }>('SELECT json FROM looks WHERE account = ?', account);
    return (r && readLook(JSON.parse(r.json))) ?? {};
  }
  setLook(account: number, look: Look): void {
    this.run('INSERT OR REPLACE INTO looks (account, json) VALUES (?, ?)', account, JSON.stringify(look));
  }

  /** a membership until then at least; one that already lasts longer is left as it is */
  private grant(account: number, tier: Tier, until: number): void {
    this.run('INSERT INTO members (account, tier, until) VALUES (?, ?, ?) ON CONFLICT (account, tier) DO UPDATE SET until = MAX(until, excluded.until)', account, tier, until);
  }

  /** Buys, or makes longer, a membership with medals. A reason when it cannot be done. */
  buy(account: number, tier: EarnedTier): string | null {
    const price = TIER_PRICE[tier], has = this.medals(account);
    if (has < price) return `${TIER_NAME[tier]} costs ${price} medals. You have ${has}.`;
    const t = this.now(), left = this.one<{ until: number }>('SELECT until FROM members WHERE account = ? AND tier = ?', account, tier)?.until ?? 0;
    this.raw.exec('SAVEPOINT buy');
    try {
      this.run("INSERT INTO medals (account, kind, ref, amount, at) VALUES (?, 'spent', ?, ?, ?)", account, `${tier}-${t}-${randomInt(2 ** 40)}`, -price, t);
      this.grant(account, tier, Math.max(t, left) + TIER_DAYS * DAY);
      this.raw.exec('RELEASE buy');
    } catch (e) {
      this.raw.exec('ROLLBACK TO buy; RELEASE buy');
      throw e;
    }
    return null;
  }

  private give(account: number, kind: 'day' | 'top' | 'win', ref: string): void {
    this.run('INSERT OR IGNORE INTO medals (account, kind, ref, amount, at) VALUES (?, ?, ?, ?, ?)', account, kind, ref, MEDALS[kind], this.now());
  }

  /** The account has given an order in a game today. */
  played(account: number, code: string): void {
    const day = Math.floor(this.now() / DAY);
    if (!this.run('INSERT OR IGNORE INTO plays (account, code, day) VALUES (?, ?, ?)', account, code, day)) return;
    this.give(account, 'day', String(day));
    this.friendPlayed(account);
  }

  /** A game that counts has ended: medals for those who won it, and for the best of the others. */
  finished(code: string, all: readonly Finisher[]): void {
    const real = all.filter((f) => (this.one<{ n: number }>('SELECT COUNT(*) AS n FROM plays WHERE account = ? AND code = ?', f.account, code)?.n ?? 0) >= RANKED_DAYS);
    if (real.length < RANKED_PLAYERS) return;
    const best = [...real].filter((f) => f.alive).sort((a, b) => Number(b.won) - Number(a.won) || b.points - a.points || a.account - b.account).slice(0, Math.floor(real.length / BEST_SHARE));
    for (const f of real) {
      if (f.won) this.give(f.account, 'win', code);
      else if (best.includes(f)) this.give(f.account, 'top', code);
    }
  }

  // ---- friends ----

  /** the account's own code to invite with, made the first time it is asked for */
  inviteCode(account: number): string {
    const has = this.one<{ code: string }>('SELECT code FROM invite_codes WHERE account = ?', account);
    if (has) return has.code;
    for (;;) {
      const code = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
      if (this.run('INSERT OR IGNORE INTO invite_codes (code, account) VALUES (?, ?)', code, account)) return code;
    }
  }

  /** A new account came by somebody's invitation; a code that is not known is let be. */
  invitedBy(friend: number, code: unknown): void {
    if (typeof code !== 'string' || !CODE.test(code)) return;
    const inviter = this.one<{ account: number }>('SELECT account FROM invite_codes WHERE code = ?', code)?.account;
    if (inviter !== undefined && inviter !== friend) this.run('INSERT OR IGNORE INTO friends (friend, inviter) VALUES (?, ?)', friend, inviter);
  }

  /** The account has got a place in a game: the first time, whoever invited it gets bronze for a while. */
  joinedGame(account: number): void {
    const f = this.one<{ inviter: number; joined: number | null }>('SELECT inviter, joined FROM friends WHERE friend = ?', account);
    if (!f || f.joined !== null) return;
    const t = this.now();
    this.run('UPDATE friends SET joined = ? WHERE friend = ?', t, account);
    this.grant(f.inviter, 'bronze', t + FRIEND.bronzeDays * DAY);
  }

  /** silver for the inviter once the friend has really played; for one friend in thirty days, the others wait their turn */
  private friendPlayed(account: number): void {
    const f = this.one<{ inviter: number; silver: number | null }>('SELECT inviter, silver FROM friends WHERE friend = ?', account);
    if (!f || f.silver !== null) return;
    const days = this.one<{ n: number }>('SELECT COUNT(DISTINCT day) AS n FROM plays WHERE account = ?', account)?.n ?? 0;
    if (days < FRIEND.friendPlays) return;
    const t = this.now(), last = this.one<{ at: number | null }>('SELECT MAX(silver) AS at FROM friends WHERE inviter = ?', f.inviter)?.at ?? null;
    if (last !== null && t - last < FRIEND.silverEveryDays * DAY) return;
    this.run('UPDATE friends SET silver = ? WHERE friend = ?', t, account);
    this.grant(f.inviter, 'silver', t + FRIEND.silverDays * DAY);
  }

  /** nothing of a removed account is left */
  forget(account: number): void {
    for (const table of ['medals', 'members', 'plays', 'looks', 'invite_codes']) this.run(`DELETE FROM ${table} WHERE account = ?`, account);
    this.run('DELETE FROM friends WHERE friend = ? OR inviter = ?', account, account);
  }
}
