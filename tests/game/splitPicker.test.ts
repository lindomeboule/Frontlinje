import { halfOf } from '../../src/game/ui/SplitPicker';

const sum = (p: object) => Object.values(p).reduce((a: number, b) => a + (b as number), 0);

test('half an army is half of every kind, and the two halves differ by one unit at most', () => {
  expect(halfOf({ infantry: 4, cavalry: 2 })).toEqual({ infantry: 2, cavalry: 1 });
  expect(sum(halfOf({ infantry: 3, cavalry: 3 }))).toBe(3);
  expect(sum(halfOf({ infantry: 1, cavalry: 1, tank: 1 }))).toBe(1);
  expect(sum(halfOf({ infantry: 5 }))).toBe(2);
});
