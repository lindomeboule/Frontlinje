import { keyOf, LETTERS } from '../../src/game/ui/keys';

const press = (key: string, more = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...more });

test('a letter, a speed and the question mark are the game\'s, whatever the case', () => {
  expect(['t', 'T', '3', '?'].map((k) => keyOf(press(k), false))).toEqual(['t', 't', '3', '?']);
  expect(['5', 'x', 'Enter', 'Escape', 'constructor'].map((k) => keyOf(press(k), false))).toEqual([null, null, null, null, null]);
});

test('what is written, held down or meant for the browser is left alone', () => {
  expect(keyOf(press('t'), true)).toBeNull();
  for (const m of ['ctrlKey', 'metaKey', 'altKey', 'repeat']) expect(keyOf(press('f', { [m]: true }), false)).toBeNull();
});

test('no letter is taken from the keys that move the map', () => {
  for (const k of 'wasd') expect(k in LETTERS).toBe(false);
});
