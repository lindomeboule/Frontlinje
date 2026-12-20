import { clearSave, deserialize, loadFromBrowser, SAVE_KEY, saveToBrowser, serialize } from '../../src/app/save';
import { createGame } from '../../src/sim';
import { runWithAi } from '../sim/helpers';

function fakeStorage(initial: Record<string, string> = {}) {
  const store = { ...initial };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  });
  return store;
}
afterEach(() => vi.unstubAllGlobals());

test('round trip keeps the state and the game continues identically', () => {
  const a = createGame({ seed: 4, nations: 6, humanNation: null });
  runWithAi(a, 500);
  const b = deserialize(serialize(a));
  expect(b).toEqual(a);
  runWithAi(a, 500);
  runWithAi(b, 500);
  expect(serialize(b)).toBe(serialize(a));
});

test.each(['', 'not json', '{}', '{"version":2}', '{"version":1,"provinces":"x"}', 'null', '[]', '{"version":1,"provinces":[],"nations":[],"armies":[],"tick":1.5}'])(
  'rejects %j',
  (s) => {
    expect(() => deserialize(s)).toThrow();
  },
);

test('save and load through the browser store', () => {
  const store = fakeStorage();
  const g = createGame({ seed: 4, nations: 6 });
  saveToBrowser(g);
  expect(typeof store[SAVE_KEY]).toBe('string');
  expect(loadFromBrowser()).toEqual(g);
  clearSave();
  expect(loadFromBrowser()).toBeNull();
});

test('broken save in the browser is discarded, not thrown', () => {
  const store = fakeStorage({ [SAVE_KEY]: '{oops' });
  expect(loadFromBrowser()).toBeNull();
  expect(store[SAVE_KEY]).toBeUndefined();
});

test('a browser that refuses storage does not crash saving or loading', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('denied'); },
  });
  expect(() => saveToBrowser(createGame({ seed: 4, nations: 6 }))).not.toThrow();
  expect(loadFromBrowser()).toBeNull();
  expect(() => clearSave()).not.toThrow();
});
