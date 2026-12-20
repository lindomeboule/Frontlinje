import { paperDayText, paperKey, readLastPaper, shouldOpenPaper, storeLastPaper } from '../../src/game/paperDay';

test('a paper opens by itself once: when nothing was read, or a later day comes', () => {
  expect(shouldOpenPaper(0, null)).toBe(true);
  expect(shouldOpenPaper(4, 3)).toBe(true);
  expect(shouldOpenPaper(3, 3)).toBe(false);
  expect(shouldOpenPaper(2, 3)).toBe(false);
});

test('papers are named by the day they tell about, counted from 1', () => {
  expect(paperDayText(0)).toBe('Dag 1');
  expect(paperDayText(11)).toBe('Dag 12');
});

function memory() {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), items };
}

test('the last read day is kept per match', () => {
  const s = memory();
  expect(readLastPaper('ABC', s)).toBeNull();
  storeLastPaper('ABC', 5, s);
  expect(s.items.get(paperKey('ABC'))).toBe('5');
  expect(readLastPaper('ABC', s)).toBe(5);
  expect(readLastPaper('XYZ', s)).toBeNull();
});

test('a broken or blocked storage counts as nothing read', () => {
  const s = memory();
  s.items.set(paperKey('ABC'), 'nonsense');
  expect(readLastPaper('ABC', s)).toBeNull();
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  expect(readLastPaper('ABC', blocked)).toBeNull();
  expect(() => storeLastPaper('ABC', 1, blocked)).not.toThrow();
  expect(readLastPaper('ABC', null)).toBeNull();
});
