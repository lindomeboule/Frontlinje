import { applyOrder, step, unitCount } from '../../src/sim';
import { BUILDING_COST, BUILDING_STEPS, UNIT_COST, UNIT_STEPS } from '../../src/sim/balance';
import { MSG } from '../../src/sim/messages';
import { armySpeed } from '../../src/sim/movement';
import { resolveConquest } from '../../src/sim/conquest';
import { landUnits, noUnits, shipCount, type GameState, type Order } from '../../src/sim/types';
import { tiny } from './helpers';

const recruit = (g: GameState, province: number, unit: string) =>
  applyOrder(g, { type: 'recruit', nation: 0, province, unit } as Order);
const wait = (g: GameState, steps: number) => {
  for (let i = 0; i < steps; i++) step(g);
};

test('recruits an engineer and a mountain trooper in barracks', () => {
  const g = tiny();
  g.provinces[0].buildings = ['barracks'];
  g.nations[0].stock = { food: 100, wood: 100, iron: 100, coal: 0, oil: 0, money: 1000 };
  expect(recruit(g, 0, 'engineer')).toEqual({ ok: true });
  expect(g.nations[0].stock).toEqual({ food: 100, wood: 80, iron: 90, coal: 0, oil: 0, money: 960 });
  expect(UNIT_STEPS.engineer).toBe(216);
  wait(g, 215);
  expect(g.armies[0].hp.engineer).toBe(0);
  wait(g, 1);
  expect(g.armies[0].hp.engineer).toBe(8);
  expect(g.provinces[0].recruiting).toBeNull();
  const before = { ...g.nations[0].stock };
  expect(recruit(g, 0, 'mountain')).toEqual({ ok: true });
  expect(before.food - g.nations[0].stock.food).toBe(15);
  expect(before.money - g.nations[0].stock.money).toBe(35);
  expect(UNIT_COST.mountain).toEqual({ food: 15, money: 35 });
  expect(UNIT_STEPS.mountain).toBe(216);
  wait(g, 216);
  expect(g.armies[0].hp.mountain).toBe(10);
});

test('a ship needs a harbour', () => {
  const g = tiny();
  g.provinces[0].terrain = 'coast';
  g.provinces[0].buildings = ['barracks'];
  expect(recruit(g, 0, 'ship')).toEqual({ ok: false, reason: MSG.buildingMissing });
  g.provinces[0].buildings = ['barracks', 'harbour'];
  g.nations[0].stock = { food: 0, wood: 100, iron: 100, coal: 100, oil: 0, money: 1000 };
  expect(recruit(g, 0, 'ship')).toEqual({ ok: true });
  expect(g.nations[0].stock).toEqual({ food: 0, wood: 60, iron: 80, coal: 90, oil: 0, money: 920 });
  expect(g.provinces[0].recruiting).toEqual({ unit: 'ship', done: 288 });
  wait(g, 288);
  expect(g.armies[0].hp.ship).toBe(10);
});

test('a harbour only by the sea', () => {
  const g = tiny();
  g.nations[0].stock = { food: 0, wood: 100, iron: 100, coal: 0, oil: 0, money: 1000 };
  const before = JSON.stringify(g);
  const r = applyOrder(g, { type: 'build', nation: 0, province: 0, building: 'harbour' });
  expect(r).toEqual({ ok: false, reason: MSG.notCoastal });
  expect(JSON.stringify(g)).toBe(before);

  g.provinces[0].terrain = 'coast';
  expect(applyOrder(g, { type: 'build', nation: 0, province: 0, building: 'harbour' })).toEqual({ ok: true });
  expect(BUILDING_COST.harbour).toEqual({ wood: 50, iron: 20, money: 100 });
  expect(g.nations[0].stock).toEqual({ food: 0, wood: 50, iron: 80, coal: 0, oil: 0, money: 900 });
  expect(BUILDING_STEPS.harbour).toBe(288);
  wait(g, 287);
  expect(g.provinces[0].buildings).toEqual([]);
  wait(g, 1);
  expect(g.provinces[0].buildings.at(-1)).toBe('harbour');
});

test('ships add no pace on land', () => {
  const g = tiny();
  const a = g.armies[0];
  a.hp = { ...noUnits(), infantry: 50, ship: 10 };
  expect(armySpeed(a)).toBe(1333);
  a.hp = { ...noUnits(), ship: 20 };
  expect(armySpeed(a)).toBe(0);
});

test('ships alone cannot march', () => {
  const g = tiny();
  g.armies[0].hp = { ...noUnits(), ship: 20 };
  const r = applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
  expect(r).toEqual({ ok: false, reason: MSG.shipsCannotMarch });
  expect(g.armies[0].path).toEqual([]);
});

test('ships alone take no province', () => {
  const g = tiny();
  g.armies = g.armies.filter((a) => a.id === 0);
  g.armies[0].hp = { ...noUnits(), ship: 20 };
  g.armies[0].at = 2;
  resolveConquest(g);
  expect(g.provinces[2].owner).toBe(1);
  g.armies[0].hp = { ...noUnits(), infantry: 20 };
  resolveConquest(g);
  expect(g.provinces[2].owner).toBe(0);
});

test('old armies count the new units as none', () => {
  const army = { hp: { ...noUnits(), infantry: 30, ship: 20 } };
  expect(unitCount(army)).toBe(5);
  expect(landUnits(army)).toBe(3);
  expect(shipCount(army)).toBe(2);
});
