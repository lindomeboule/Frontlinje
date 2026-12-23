import { CHOICES, DEFAULTS, LOOK_FILTER, readSettings } from '../../src/game/settings';
import { battleBegun } from '../../src/game/sound';

test('stored settings are read back, and anything strange becomes the usual', () => {
  expect(readSettings(null)).toEqual(DEFAULTS);
  expect(readSettings('{nonsense')).toEqual(DEFAULTS);
  expect(readSettings(JSON.stringify({ graphics: 'light', look: 'purple', volume: 0, armies: 7 }))).toEqual({ ...DEFAULTS, graphics: 'light', volume: 0 });
  expect(readSettings(JSON.stringify({ volume: 900 })).volume).toBe(DEFAULTS.volume);
  for (const l of CHOICES.look) expect(typeof LOOK_FILTER[l]).toBe('string');
});

test('only a new battle of one\'s own is heard', () => {
  const e = { tick: 10, type: 'battle' as const, nations: [1, 2], province: 0 };
  expect(battleBegun([e], 1, 9)).toBe(true);
  expect(battleBegun([e], 1, 10)).toBe(false);
  expect(battleBegun([e], 3, 9)).toBe(false);
});
