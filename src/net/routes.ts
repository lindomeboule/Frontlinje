// Which screen an address means, and the links a match hands out.
// A player key only ever travels after '#': the browser never sends that part to a server.

export type Route = { kind: 'single' } | { kind: 'invite'; code: string } | { kind: 'play'; code: string; key: string | null };

/** keys are base64url, as made by the server */
const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const CODE = '([A-Za-z0-9]{1,16})';

/** The screen for an address. Only the hash can carry a key; a query string never counts. */
export function parseRoute(pathname: string, hash: string): Route {
  // a pathname has no query string, but a full path might be passed in: it is cut off unread
  const path = pathname.split('?')[0].replace(/\/+$/, '');
  let m = new RegExp(`^/m/${CODE}$`).exec(path);
  if (m) return { kind: 'invite', code: m[1].toUpperCase() };
  m = new RegExp(`^/m/${CODE}/(?:play|spela)$`).exec(path); // swedish-ok: /spela is the old name of /play, kept for old links
  if (m) return { kind: 'play', code: m[1].toUpperCase(), key: keyFromHash(hash) };
  // the address a push notice opens: the key comes from this browser's storage
  m = new RegExp(`^/match/${CODE}$`).exec(path);
  if (m) return { kind: 'play', code: m[1].toUpperCase(), key: null };
  return { kind: 'single' };
}

function keyFromHash(hash: string): string | null {
  const k = new URLSearchParams(hash.replace(/^#/, '')).get('k');
  return k !== null && KEY_PATTERN.test(k) ? k : null;
}

export function inviteLink(origin: string, code: string): string {
  return `${origin}/m/${code}`;
}

/** The player's own link: whoever has it plays that player's country. */
export function personalLink(origin: string, code: string, key: string): string {
  return `${origin}/m/${code}/play#k=${key}`;
}

export interface KeyStorage {
  getItem(name: string): string | null;
  setItem(name: string, value: string): void;
}

export const keyName = (code: string): string => `frontlinje.key.${code}`;

function browserStorage(): KeyStorage | null {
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

/** Keeps a match key in this browser; a blocked storage is let be. */
export function storeKey(code: string, key: string, storage: KeyStorage | null = browserStorage()): void {
  try {
    storage?.setItem(keyName(code), key);
  } catch {
    // private mode or full: the personal link still works
  }
}
