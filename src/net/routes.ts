// Which screen an address means, and the links a match hands out.
// A player key only ever travels after '#': the browser never sends that part to a server.

export type Route = { kind: 'home' } | { kind: 'single' } | { kind: 'create' } | { kind: 'help' } | { kind: 'privacy' } | { kind: 'feedback' } | { kind: 'account'; reset: string | null } | { kind: 'invite'; code: string } | { kind: 'play'; code: string; key: string | null };

/** keys are base64url, as made by the server */
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const CODE = '([A-Za-z0-9]{1,16})';

export const SOLO_PATH = '/solo';
export const CREATE_PATH = '/new';
export const HELP_PATH = '/help';
export const PRIVACY_PATH = '/privacy';
export const FEEDBACK_PATH = '/feedback';
export const ACCOUNT_PATH = '/account';

/** The screen for an address. Only the hash can carry a key; a query string never counts. */
export function parseRoute(pathname: string, hash: string): Route {
  // a pathname has no query string, but a full path might be passed in: it is cut off unread
  const path = pathname.split('?')[0].replace(/\/+$/, '');
  let m = new RegExp(`^/m/${CODE}$`).exec(path);
  if (m) return { kind: 'invite', code: m[1].toUpperCase() };
  m = new RegExp(`^/m/${CODE}/(?:play|spela)$`).exec(path); // /spela is the old name of /play
  if (m) return { kind: 'play', code: m[1].toUpperCase(), key: keyFromHash(hash) };
  // the address a push notice opens: the key comes from this browser's storage
  m = new RegExp(`^/match/${CODE}$`).exec(path);
  if (m) return { kind: 'play', code: m[1].toUpperCase(), key: null };
  if (path === SOLO_PATH) return { kind: 'single' };
  if (path === CREATE_PATH) return { kind: 'create' };
  if (path === HELP_PATH) return { kind: 'help' };
  if (path === PRIVACY_PATH) return { kind: 'privacy' };
  if (path === FEEDBACK_PATH) return { kind: 'feedback' };
  if (path === ACCOUNT_PATH) return { kind: 'account', reset: /^#reset=([A-Za-z0-9_-]{1,64})$/.exec(hash)?.[1] ?? null };
  return { kind: 'home' };
}

function keyFromHash(hash: string): string | null {
  const k = new URLSearchParams(hash.replace(/^#/, '')).get('k');
  return k !== null && KEY_PATTERN.test(k) ? k : null;
}

/** the invitation to a match; with `from`, the code of whoever sends it, which stays after '#' */
export function inviteLink(origin: string, code: string, from?: string): string {
  return `${origin}/m/${code}${from ? `#from=${from}` : ''}`;
}
/** the invitation to the game itself */
export const friendLink = (origin: string, from: string): string => `${origin}/#from=${from}`;

const INVITER = 'frontlinje.from';
/** who sent the link in an address, or null */
export const inviterIn = (hash: string): string | null => /^#from=([A-Z2-9]{8})$/.exec(hash)?.[1] ?? null;
/** remembers (or forgets) who invited this browser, until it makes an account */
export function keepInviter(code: string | null): void {
  try {
    if (code) localStorage.setItem(INVITER, code);
    else localStorage.removeItem(INVITER);
  } catch {
    // no storage: the account is made without it
  }
}
export function inviter(): string | null {
  try {
    return localStorage.getItem(INVITER);
  } catch {
    return null;
  }
}

/** The player's own link: whoever has it plays that player's country. */
export function personalLink(origin: string, code: string, key: string): string {
  return `${origin}/m/${code}/play#k=${key}`;
}

export interface KeyStorage {
  getItem(name: string): string | null;
  setItem(name: string, value: string): void;
}

/** a storage whose names can be gone through */
export interface ListedStorage extends KeyStorage {
  readonly length: number;
  key(i: number): string | null;
}

export const keyName = (code: string): string => `frontlinje.key.${code}`;

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The key this browser keeps for a match, or null. */
export function loadKey(code: string, storage: KeyStorage | null = browserStorage()): string | null {
  try {
    const k = storage?.getItem(keyName(code)) ?? null;
    return k !== null && KEY_PATTERN.test(k) ? k : null;
  } catch {
    return null;
  }
}

/** lets go of the keys to these matches */
export function forgetKeys(codes: readonly string[]): void {
  try {
    for (const c of codes) localStorage.removeItem(keyName(c));
  } catch {
    // no storage: nothing is kept
  }
}

/** The matches this browser has a key to. */
export function myMatches(storage: ListedStorage | null = browserStorage()): { code: string; key: string }[] {
  const out: { code: string; key: string }[] = [];
  try {
    const prefix = keyName('');
    for (let i = 0; storage && i < storage.length; i++) {
      const name = storage.key(i);
      const code = name?.startsWith(prefix) ? name.slice(prefix.length) : '';
      const key = new RegExp(`^${CODE}$`).test(code) ? loadKey(code, storage) : null;
      if (key) out.push({ code, key });
    }
  } catch {
    // no storage to read: no matches known
  }
  return out;
}

/** Keeps a match key in this browser; a blocked storage is let be. */
export function storeKey(code: string, key: string, storage: KeyStorage | null = browserStorage()): void {
  try {
    storage?.setItem(keyName(code), key);
  } catch {
    // private mode or full: the personal link still works
  }
}
