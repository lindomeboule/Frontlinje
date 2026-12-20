import { inviteLink, keyName, loadKey, parseRoute, personalLink, storeKey } from '../../src/net/routes';

const KEY = 'AbCdEfGhIjKlMnOpQrSt_-';

test('an unknown path is the single-player game', () => {
  expect(parseRoute('/', '')).toEqual({ kind: 'single' });
  expect(parseRoute('/index.html', '')).toEqual({ kind: 'single' });
  expect(parseRoute('/m/', '')).toEqual({ kind: 'single' });
  expect(parseRoute('/m/K7Q2ZP/other', '')).toEqual({ kind: 'single' });
  expect(parseRoute('/m/K7Q2ZP/play/more', '')).toEqual({ kind: 'single' });
});

test('/m/CODE is an invite', () => {
  expect(parseRoute('/m/K7Q2ZP', '')).toEqual({ kind: 'invite', code: 'K7Q2ZP' });
  expect(parseRoute('/m/K7Q2ZP/', '')).toEqual({ kind: 'invite', code: 'K7Q2ZP' });
  // codes are case-insensitive, as on the server
  expect(parseRoute('/m/k7q2zp', '')).toEqual({ kind: 'invite', code: 'K7Q2ZP' });
});

test('/m/CODE/play#k=<key> plays with the key from the hash', () => {
  expect(parseRoute('/m/K7Q2ZP/play', `#k=${KEY}`)).toEqual({ kind: 'play', code: 'K7Q2ZP', key: KEY });
  expect(parseRoute('/m/K7Q2ZP/play', `#x=1&k=${KEY}`)).toEqual({ kind: 'play', code: 'K7Q2ZP', key: KEY });
});

test('/m/CODE/play without a key in the hash plays with key null', () => {
  expect(parseRoute('/m/K7Q2ZP/play', '')).toEqual({ kind: 'play', code: 'K7Q2ZP', key: null });
  expect(parseRoute('/m/K7Q2ZP/play', '#')).toEqual({ kind: 'play', code: 'K7Q2ZP', key: null });
  // a malformed key is no key
  expect(parseRoute('/m/K7Q2ZP/play', '#k=not a key!')).toEqual({ kind: 'play', code: 'K7Q2ZP', key: null });
});

test('the old /m/CODE/spela link still plays', () => {
  expect(parseRoute('/m/K7Q2ZP/spela', `#k=${KEY}`)).toEqual({ kind: 'play', code: 'K7Q2ZP', key: KEY });
  expect(parseRoute('/m/K7Q2ZP/spela', '')).toEqual({ kind: 'play', code: 'K7Q2ZP', key: null });
  expect(parseRoute('/m/K7Q2ZP/spela/', '')).toEqual({ kind: 'play', code: 'K7Q2ZP', key: null });
});

test('a key in the query string is ignored', () => {
  expect(parseRoute(`/m/K7Q2ZP/play?k=${KEY}`, '')).toEqual({ kind: 'play', code: 'K7Q2ZP', key: null });
  expect(parseRoute(`/m/K7Q2ZP?k=${KEY}`, '')).toEqual({ kind: 'invite', code: 'K7Q2ZP' });
});

test('the push notice link /match/CODE plays with the stored key', () => {
  expect(parseRoute('/match/K7Q2ZP', '')).toEqual({ kind: 'play', code: 'K7Q2ZP', key: null });
});

test('links put the key after # only', () => {
  expect(inviteLink('https://frontlinje.example', 'K7Q2ZP')).toBe('https://frontlinje.example/m/K7Q2ZP');
  const link = personalLink('https://frontlinje.example', 'K7Q2ZP', KEY);
  expect(link).toBe(`https://frontlinje.example/m/K7Q2ZP/play#k=${KEY}`);
  const u = new URL(link);
  expect(u.search).toBe('');
  expect(u.pathname).not.toContain(KEY);
  expect(parseRoute(u.pathname, u.hash)).toEqual({ kind: 'play', code: 'K7Q2ZP', key: KEY });
});

test('keys are stored per match under frontlinje.key.<code>', () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
  expect(keyName('K7Q2ZP')).toBe('frontlinje.key.K7Q2ZP');
  expect(loadKey('K7Q2ZP', storage)).toBeNull();
  storeKey('K7Q2ZP', KEY, storage);
  expect(data.get('frontlinje.key.K7Q2ZP')).toBe(KEY);
  expect(loadKey('K7Q2ZP', storage)).toBe(KEY);
  expect(loadKey('OTHER1', storage)).toBeNull();
});

test('a broken storage is no storage', () => {
  const storage = {
    getItem: (): string | null => {
      throw new Error('blocked');
    },
    setItem: (): void => {
      throw new Error('blocked');
    },
  };
  expect(loadKey('K7Q2ZP', storage)).toBeNull();
  expect(() => storeKey('K7Q2ZP', KEY, storage)).not.toThrow();
});
