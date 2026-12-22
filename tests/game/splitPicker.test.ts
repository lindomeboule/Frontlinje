import { bestHalf, halfOf } from '../../src/game/ui/SplitPicker';

const sum = (p: object) => Object.values(p).reduce((a: number, b) => a + (b as number), 0);

test('half an army is half of every kind, and the two halves differ by one unit at most', () => {
  expect(halfOf({ infantry: 4, cavalry: 2 })).toEqual({ infantry: 2, cavalry: 1 });
  expect(sum(halfOf({ infantry: 3, cavalry: 3 }))).toBe(3);
  expect(sum(halfOf({ infantry: 1, cavalry: 1, tank: 1 }))).toBe(1);
  expect(sum(halfOf({ infantry: 5 }))).toBe(2);
});

test('the best half for attack leaves the best half for defence behind, and the other way round', () => {
  const army = { infantry: 4, cavalry: 2, machinegun: 3, tank: 1, ship: 2 };
  expect(bestHalf(army, 'attack')).toMatchObject({ tank: 1, cavalry: 2, infantry: 2 });
  expect(bestHalf(army, 'defence')).toMatchObject({ machinegun: 3, infantry: 2 });
  for (const task of ['attack', 'defence'] as const) {
    expect(sum(bestHalf(army, task))).toBe(5);
    expect(bestHalf(army, task)).not.toHaveProperty('ship');
  }
  expect(sum(bestHalf({ infantry: 3 }, 'attack'))).toBe(1);
});
