import { armyPower, edgePercent, noUnits, STRONG_AGAINST, UNIT_TYPES } from '../../src/sim';
import { armyStrength, type Battle } from '../../src/sim/combat';
import { place, tiny } from './helpers';

test('theNumberIsTheSumOfItsUnits', () => {
  expect(armyPower({ ...noUnits(), infantry: 5, artillery: 2 })).toBe(20);
  expect(armyPower(noUnits())).toBe(0);
  expect(armyPower({ ...noUnits(), ship: 3 })).toBe(0);
});

test('aUnitDoesHalfAsMuchAgainToWhatItIsGoodAgainstByItsShare', () => {
  const foes = (over: object) => ({ ...noUnits(), ...over });
  expect(edgePercent('infantry', foes({ cavalry: 4 }), 'plain')).toBe(150);
  expect(edgePercent('infantry', foes({ cavalry: 2, artillery: 2 }), 'plain')).toBe(125);
  expect(edgePercent('infantry', foes({ infantry: 9 }), 'plain')).toBe(100);
  expect(edgePercent('mountain', foes({ infantry: 9 }), 'plain')).toBe(100);
  expect(edgePercent('mountain', foes({ infantry: 9 }), 'mountain')).toBe(150);
  expect(edgePercent('armored', noUnits(), null)).toBe(100);
  // nobody is good against itself, and no two are good against each other
  for (const a of UNIT_TYPES) for (const b of STRONG_AGAINST[a]) expect([a, b, STRONG_AGAINST[b].includes(a)]).toEqual([a, b, false]);
});

test('theBattleUsesIt', () => {
  const g = tiny();
  place(g, 0, 2);
  place(g, 1, 2);
  const [mine, horse] = [0, 1].map((o) => g.armies.find((a) => a.owner === o)!);
  mine.hp = { ...noUnits(), infantry: 40 };
  horse.hp = { ...noUnits(), cavalry: 40 };
  const battle: Battle = { province: 2, inProvince: true, armies: [mine, horse] };
  expect(armyStrength(g, battle, mine, false)).toBe(12); // 4 × 2, half as much again
  horse.hp = { ...noUnits(), infantry: 40 };
  expect(armyStrength(g, battle, mine, false)).toBe(8);
});
