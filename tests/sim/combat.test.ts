import { applyOrder } from '../../src/sim/orders';
import { step } from '../../src/sim/step';
import { place, tiny } from './helpers';

test('equal armies on neutral ground both take damage each hour and one side eventually dies', () => {
  const g = tiny();
  g.provinces[1].owner = 2; // owned by neither
  place(g, 0, 1);
  place(g, 1, 1);
  step(g);
  expect(g.armies.every((a) => a.inBattle)).toBe(true);
  expect(g.events.filter((e) => e.type === 'battle')).toEqual([{ tick: 0, type: 'battle', nations: [0, 1], province: 1 }]);
  for (let i = 0; i < 6; i++) step(g);
  expect(g.armies.every((a) => a.hp.infantry < 50)).toBe(true);
  for (let i = 0; i < 2000 && g.armies.length === 2; i++) step(g);
  expect(g.armies.length).toBeLessThan(2);
  expect(g.events.some((e) => e.type === 'armyDestroyed')).toBe(true);
  expect(g.events.filter((e) => e.type === 'battle').length).toBe(1);
});

test('first round on neutral plain deals 8 to 12 damage per side (5 units x 2, roll 80-120 percent)', () => {
  const g = tiny();
  g.provinces[1].owner = 2;
  place(g, 0, 1);
  place(g, 1, 1);
  step(g);
  for (const a of g.armies) {
    expect(50 - a.hp.infantry).toBeGreaterThanOrEqual(8);
    expect(50 - a.hp.infantry).toBeLessThanOrEqual(12);
  }
});

test('mountain owner takes about half damage', () => {
  const g = tiny();
  g.provinces[1].terrain = 'mountain';
  g.provinces[1].morale = 100; // owner 0
  place(g, 0, 1);
  place(g, 1, 1);
  for (let i = 0; i < 7; i++) step(g);
  const def = g.armies.find((a) => a.owner === 0)!;
  const att = g.armies.find((a) => a.owner === 1)!;
  expect(50 - def.hp.infantry).toBeLessThan(50 - att.hp.infantry);
});

test('low morale weakens the owner of the province', () => {
  const g = tiny();
  g.provinces[1].morale = 0; // owner 0 fights at half strength
  place(g, 0, 1);
  place(g, 1, 1);
  step(g);
  const att = g.armies.find((a) => a.owner === 1)!;
  expect(50 - att.hp.infantry).toBeLessThanOrEqual(6);
});

test('armies marching toward each other on the same road stop and fight', () => {
  const g = tiny();
  place(g, 0, 1);
  place(g, 1, 2);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
  applyOrder(g, { type: 'move', nation: 1, army: 1, to: 1 });
  for (let i = 0; i < 30; i++) step(g);
  expect(g.armies.every((a) => a.inBattle)).toBe(true);
  expect(g.armies[0].at).toBe(1);
  expect(g.armies[1].at).toBe(2);
  expect(g.armies.every((a) => a.hp.infantry < 50)).toBe(true);
});

test('armies on the same road in the same direction do not fight', () => {
  const g = tiny();
  place(g, 0, 1);
  place(g, 1, 1);
  g.armies[0].path = [2];
  g.armies[1].path = [2];
  g.armies[1].progressM = 5000;
  step(g);
  expect(g.armies.some((a) => a.inBattle)).toBe(false);
});

test('arriving in a province with an enemy army stops the march', () => {
  const g = tiny();
  g.provinces[1].owner = 1; // enemy holds the province in the way
  g.provinces[3].owner = 0;
  place(g, 1, 1);
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
  for (let i = 0; i < 46; i++) step(g);
  expect(g.armies.find((a) => a.id === 0)).toMatchObject({ at: 1, path: [], inBattle: true });
});

test('three nations in one province: nobody crashes, damage is shared', () => {
  const g = tiny();
  g.nations.push({ ...g.nations[1], id: 2, name: 'Tredje' });
  g.armies.push({ id: 2, owner: 2, hp: { infantry: 50 }, at: 1, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  place(g, 0, 1);
  place(g, 1, 1);
  for (let i = 0; i < 7; i++) step(g);
  expect(g.armies.length).toBe(3);
  expect(g.armies.every((a) => a.hp.infantry < 50 && a.hp.infantry > 0)).toBe(true);
});

test('five nations of one unit each do not stall forever', () => {
  const g = tiny();
  g.provinces[1].owner = 9;
  g.armies = [];
  for (let n = 0; n < 5; n++) {
    if (n > 1) g.nations.push({ ...g.nations[1], id: n, name: `N${n}` });
    g.armies.push({ id: n, owner: n, hp: { infantry: 10 }, at: 1, path: [], progressM: 0, inBattle: false });
  }
  for (let i = 0; i < 6 * 40; i++) step(g);
  expect(g.armies.filter((a) => a.at === 1).length).toBeLessThanOrEqual(1);
});

test('battle ends: survivor is released', () => {
  const g = tiny();
  place(g, 0, 1);
  place(g, 1, 1);
  g.armies[1].hp.infantry = 1;
  for (let i = 0; i < 8; i++) step(g);
  expect(g.armies.length).toBe(1);
  expect(g.armies[0].inBattle).toBe(false);
});

test('two armies of the same nation share a province in peace', () => {
  const g = tiny();
  applyOrder(g, { type: 'split', nation: 0, army: 0, units: 2 });
  step(g);
  expect(g.armies.some((a) => a.inBattle)).toBe(false);
});
