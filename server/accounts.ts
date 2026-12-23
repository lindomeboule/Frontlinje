// Accounts: a name, an email and a password; signing in and out, and a new password by email.
// Passwords are kept only as salted scrypt hashes. Session and reset keys are random and kept only as SHA-256 hashes.
import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface Account {
  id: number;
  name: string;
  email: string;
}
type Answer<T> = ({ ok: true } & T) | { ok: false; status: number; reason: string };
const refuse = (status: number, reason: string): { ok: false; status: number; reason: string } => ({ ok: false, status, reason });

/** sends one email; false when it could not be sent */
export type MailSender = (to: string, subject: string, text: string) => Promise<boolean>;

const HOUR = 3600 * 1000, DAY = 24 * HOUR;
export const SESSION_MS = 90 * DAY;
export const RESET_MS = HOUR;
/** an account unused for this long is removed, after a warning by email this long before */
export const ACCOUNT_IDLE_MS = 730 * DAY, WARN_BEFORE_MS = 30 * DAY;
export const PASSWORD_MIN = 8, PASSWORD_MAX = 200;
export const ACCOUNT_NAME_MIN = 3, ACCOUNT_NAME_MAX = 20;
/** wrong passwords for one email before it has to wait, and for how long */
const WRONG_MAX = 10, WRONG_WINDOW = 15 * 60 * 1000;
/** password hashes under way at once; each takes about 32 MB */
const HASHES_MAX = 16;

const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const newToken = (): string => randomBytes(32).toString('base64url');
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  warned INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account INTEGER NOT NULL,
  used INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account);
CREATE TABLE IF NOT EXISTS resets (
  token_hash TEXT PRIMARY KEY,
  account INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS extra_keys (
  key_hash TEXT PRIMARY KEY,
  player INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS extra_keys_player ON extra_keys (player);
`;

export const cleanEmail = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\.]{2,}$/.test(e) ? e : null;
};
export const cleanAccountName = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const n = v.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return n.length >= ACCOUNT_NAME_MIN && n.length <= ACCOUNT_NAME_MAX && /^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(n) ? n : null;
};
const passwordOk = (v: unknown): v is string => typeof v === 'string' && v.length >= PASSWORD_MIN && v.length <= PASSWORD_MAX;

const BAD_NAME = `A name has ${ACCOUNT_NAME_MIN} to ${ACCOUNT_NAME_MAX} letters, digits or spaces.`;
const BAD_EMAIL = 'That does not look like an email address.';
const BAD_PASSWORD = `A password needs at least ${PASSWORD_MIN} characters.`;
const WRONG = 'Wrong email or password.';
const BUSY = 'The server is busy. Try again in a moment.';

interface Row { id: number; name: string; email: string; salt: string; hash: string }

export class Accounts {
  private hashing = 0;
  private readonly wrong = new Map<string, { start: number; n: number }>();

  constructor(private readonly raw: DatabaseSync, private readonly now: () => number) {
    raw.exec(SCHEMA);
    const columns = (raw.prepare('PRAGMA table_info(players)').all() as unknown as { name: string }[]).map((c) => c.name);
    // null: a player from before there were accounts
    if (!columns.includes('account')) raw.exec('ALTER TABLE players ADD COLUMN account INTEGER');
    raw.exec('CREATE INDEX IF NOT EXISTS players_account ON players (account)');
    // when the account was last used, and when it was warned of being removed; older accounts are counted from now
    if (!(raw.prepare('PRAGMA table_info(accounts)').all() as unknown as { name: string }[]).some((c) => c.name === 'seen')) {
      raw.exec('ALTER TABLE accounts ADD COLUMN seen INTEGER NOT NULL DEFAULT 0; ALTER TABLE accounts ADD COLUMN warned INTEGER');
      raw.prepare('UPDATE accounts SET seen = ?').run(now());
    }
  }

  private one<T>(sql: string, ...args: (string | number)[]): T | undefined {
    return this.raw.prepare(sql).get(...args) as unknown as T | undefined;
  }

  private async hash(password: string, salt: string): Promise<string | null> {
    if (this.hashing >= HASHES_MAX) return null;
    this.hashing++;
    try {
      return await new Promise((done, fail) => scrypt(password, salt, 32, COST, (e, key) => (e ? fail(e) : done(key.toString('hex')))));
    } finally {
      this.hashing--;
    }
  }

  /** the account is in use: a warning no longer counts */
  private seen(account: number): void {
    this.raw.prepare('UPDATE accounts SET seen = ?, warned = NULL WHERE id = ?').run(this.now(), account);
  }

  private session(account: number): string {
    const token = newToken();
    this.seen(account);
    this.raw.prepare('INSERT INTO sessions (token_hash, account, used) VALUES (?, ?, ?)').run(sha(token), account, this.now());
    return token;
  }

  async create(nameIn: unknown, emailIn: unknown, password: unknown): Promise<Answer<{ account: Account; token: string }>> {
    const name = cleanAccountName(nameIn), email = cleanEmail(emailIn);
    if (!name) return refuse(400, BAD_NAME);
    if (!email) return refuse(400, BAD_EMAIL);
    if (!passwordOk(password)) return refuse(400, BAD_PASSWORD);
    const taken = (): { ok: false; status: number; reason: string } | null =>
      this.one('SELECT 1 FROM accounts WHERE name_key = ?', name.toLowerCase()) ? refuse(409, 'That name is taken. Choose another.')
        : this.one('SELECT 1 FROM accounts WHERE email = ?', email) ? refuse(409, 'There is already an account with that email. Log in instead.') : null;
    const before = taken();
    if (before) return before;
    const salt = randomBytes(16).toString('hex'), hash = await this.hash(password, salt);
    if (!hash) return refuse(503, BUSY);
    // somebody may have been quicker while the password was hashed
    const after = taken();
    if (after) return after;
    const id = Number(this.raw.prepare('INSERT INTO accounts (name, name_key, email, salt, hash, created) VALUES (?, ?, ?, ?, ?, ?)').run(name, name.toLowerCase(), email, salt, hash, this.now()).lastInsertRowid);
    return { ok: true, account: { id, name, email }, token: this.session(id) };
  }

  /** the account when the password is right; the same time and answer whether or not the email is known */
  private async check(email: string, password: unknown): Promise<Answer<{ row: Row }>> {
    const t = this.now();
    if (this.wrong.size > 10_000) for (const [k, w] of this.wrong) if (t - w.start >= WRONG_WINDOW) this.wrong.delete(k);
    let w = this.wrong.get(email);
    if (w && t - w.start >= WRONG_WINDOW) this.wrong.delete(email), (w = undefined);
    if (w && w.n >= WRONG_MAX) return refuse(429, 'Too many wrong passwords. Wait a quarter of an hour.');
    // counted before the answer is known, so that many tries at once are counted too
    if (!w) this.wrong.set(email, (w = { start: t, n: 0 }));
    w.n++;
    const row = this.one<Row>('SELECT * FROM accounts WHERE email = ?', email);
    const given = await this.hash(typeof password === 'string' ? password.slice(0, PASSWORD_MAX + 1) : '', row?.salt ?? 'nobody');
    if (!given) {
      w.n--;
      return refuse(503, BUSY);
    }
    if (!row || !timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(row.hash, 'hex'))) return refuse(401, WRONG);
    this.wrong.delete(email);
    return { ok: true, row };
  }

  async logIn(emailIn: unknown, password: unknown): Promise<Answer<{ account: Account; token: string }>> {
    const email = cleanEmail(emailIn);
    if (!email) return refuse(401, WRONG);
    const r = await this.check(email, password);
    if (!r.ok) return r;
    const { id, name } = r.row;
    return { ok: true, account: { id, name, email }, token: this.session(id) };
  }

  /** whose session this is; one unused for long has run out */
  bySession(token: string | null): Account | null {
    if (!token || !TOKEN.test(token)) return null;
    const t = this.now(), h = sha(token);
    const s = this.one<{ account: number; used: number }>('SELECT account, used FROM sessions WHERE token_hash = ?', h);
    if (!s) return null;
    if (t - s.used >= SESSION_MS) {
      this.raw.prepare('DELETE FROM sessions WHERE token_hash = ?').run(h);
      return null;
    }
    if (t - s.used >= DAY) {
      this.raw.prepare('UPDATE sessions SET used = ? WHERE token_hash = ?').run(t, h);
      this.seen(s.account);
    }
    const a = this.one<Row>('SELECT * FROM accounts WHERE id = ?', s.account);
    return a ? { id: a.id, name: a.name, email: a.email } : null;
  }

  logOut(token: string | null): void {
    if (token) this.raw.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
  }

  /** a reset key for the account with this email, or null when there is none; the last one stops working */
  resetFor(emailIn: unknown): { email: string; token: string } | null {
    const email = cleanEmail(emailIn), a = email ? this.one<Row>('SELECT * FROM accounts WHERE email = ?', email) : undefined;
    if (!a) return null;
    const token = newToken();
    this.raw.prepare('DELETE FROM resets WHERE account = ? OR expires < ?').run(a.id, this.now());
    this.raw.prepare('INSERT INTO resets (token_hash, account, expires) VALUES (?, ?, ?)').run(sha(token), a.id, this.now() + RESET_MS);
    return { email: a.email, token };
  }

  /** a new password by a reset key: works once, and signs the account out everywhere else */
  async reset(token: unknown, password: unknown): Promise<Answer<{ account: Account; token: string; players: number[] }>> {
    const gone = refuse(400, 'The link has run out. Ask for a new one.');
    if (typeof token !== 'string' || !TOKEN.test(token)) return gone;
    if (!passwordOk(password)) return refuse(400, BAD_PASSWORD);
    const find = () => this.one<{ account: number }>('SELECT account FROM resets WHERE token_hash = ? AND expires >= ?', sha(token), this.now());
    if (!find()) return gone;
    const salt = randomBytes(16).toString('hex'), hash = await this.hash(password, salt);
    if (!hash) return refuse(503, BUSY);
    const r = find();
    const a = r && this.one<Row>('SELECT * FROM accounts WHERE id = ?', r.account);
    if (!a) return gone;
    this.raw.prepare('DELETE FROM resets WHERE account = ?').run(a.id);
    this.raw.prepare('UPDATE accounts SET salt = ?, hash = ? WHERE id = ?').run(salt, hash, a.id);
    this.wrong.delete(a.email);
    const players = this.shutOut(a.id);
    return { ok: true, account: { id: a.id, name: a.name, email: a.email }, token: this.session(a.id), players };
  }

  /** every session and every match key of the account stops working */
  private shutOut(account: number): number[] {
    const players = this.playersOf(account).map((p) => p.id);
    this.raw.prepare('DELETE FROM sessions WHERE account = ?').run(account);
    for (const id of players) {
      this.raw.prepare('DELETE FROM extra_keys WHERE player = ?').run(id);
      this.raw.prepare('UPDATE players SET key_hash = ? WHERE id = ?').run(sha(newToken()), id);
    }
    return players;
  }

  /** the account and everything that says who it was; the countries it led go on without it */
  async remove(account: Account, password: unknown): Promise<Answer<{ players: number[] }>> {
    const r = await this.check(account.email, password);
    if (!r.ok) return r;
    return { ok: true, players: this.erase(account.id) };
  }

  /** removes an account without asking for its password; returns the players it was */
  erase(account: number): number[] {
    const players = this.shutOut(account);
    this.raw.prepare('UPDATE players SET name = ?, push = NULL, account = NULL WHERE account = ?').run('Former player', account);
    this.raw.prepare('DELETE FROM resets WHERE account = ?').run(account);
    this.raw.prepare('DELETE FROM accounts WHERE id = ?').run(account);
    return players;
  }

  // ---- accounts nobody uses ----

  /** accounts to warn that they will be removed; those with a place in a game are in use */
  toWarn(): (Account & { seen: number })[] {
    return this.raw.prepare('SELECT id, name, email, seen FROM accounts WHERE warned IS NULL AND seen <= ? AND id NOT IN (SELECT account FROM players WHERE account IS NOT NULL) ORDER BY seen')
      .all(this.now() - ACCOUNT_IDLE_MS + WARN_BEFORE_MS) as unknown as (Account & { seen: number })[];
  }

  /** the warning has been sent, unless the account was used meanwhile */
  setWarned(a: { id: number; seen: number }): void {
    this.raw.prepare('UPDATE accounts SET warned = ? WHERE id = ? AND seen = ?').run(this.now(), a.id, a.seen);
  }

  /** accounts whose time is up: unused for long enough, and warned long enough ago */
  toRemove(): number[] {
    return (this.raw.prepare('SELECT id FROM accounts WHERE seen <= ? AND warned <= ? AND id NOT IN (SELECT account FROM players WHERE account IS NOT NULL)')
      .all(this.now() - ACCOUNT_IDLE_MS, this.now() - WARN_BEFORE_MS) as unknown as { id: number }[]).map((r) => r.id);
  }

  // ---- its places in matches ----

  setPlayer(player: number, account: number): void {
    this.raw.prepare('UPDATE players SET account = ? WHERE id = ?').run(account, player);
  }

  playersOf(account: number): { id: number; code: string }[] {
    return this.raw.prepare('SELECT id, code FROM players WHERE account = ? ORDER BY id DESC').all(account) as unknown as { id: number; code: string }[];
  }

  /** the account that plays as this player; null for a player without one */
  accountOf(player: number): number | null {
    return this.one<{ account: number | null }>('SELECT account FROM players WHERE id = ?', player)?.account ?? null;
  }

  playerIn(account: number, code: string): number | null {
    return this.one<{ id: number }>('SELECT id FROM players WHERE account = ? AND code = ?', account, code)?.id ?? null;
  }

  /** one more key to a place in a match, for another browser of the same account; the oldest go when there are many */
  addKey(player: number, keyHash: string): void {
    this.raw.prepare('INSERT INTO extra_keys (key_hash, player) VALUES (?, ?)').run(keyHash, player);
    this.raw.prepare('DELETE FROM extra_keys WHERE player = ? AND rowid NOT IN (SELECT rowid FROM extra_keys WHERE player = ? ORDER BY rowid DESC LIMIT 10)').run(player, player);
  }
}

/** Email by Resend (https://resend.com); `from` is an address on a domain set up there. */
export const resendMail = (apiKey: string, from: string): MailSender => async (to, subject, text) => {
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    // the answer may repeat the address: only its number is logged
    if (!r.ok) console.error(`Mail was refused: ${r.status}`);
    return r.ok;
  } catch {
    console.error('Mail could not be sent');
    return false;
  }
};
