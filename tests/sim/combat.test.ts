import { noUnits } from '../../src/sim';
import { applyOrder } from '../../src/sim/orders';
import { step } from '../../src/sim/step';
import { place, tiny, allAtWar } from './helpers';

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
  for (let i = 0; i < 5; i++) step(g);
  expect(g.armies.find((a) => a.id === 0)).toMatchObject({ at: 1, path: [], inBattle: true });
});

test('three nations in one province: nobody crashes, damage is shared', () => {
  const g = tiny();
  g.nations.push({ ...g.nations[1], id: 2, name: 'Tredje' });
  g.armies.push({ id: 2, owner: 2, hp: { ...noUnits(), infantry: 50, cavalry: 0, artillery: 0, armored: 0 }, at: 1, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  allAtWar(g);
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
    g.armies.push({ id: n, owner: n, hp: { ...noUnits(), infantry: 10, cavalry: 0, artillery: 0, armored: 0 }, at: 1, path: [], progressM: 0, inBattle: false });
  }
  allAtWar(g);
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

// ---- stage 2: unit types, fortress ----
import { armySpeed } from '../../src/sim/movement';

function duel(setup: (g: ReturnType<typeof tiny>) => void): [number, number] {
  let lostAttacker = 0, lostDefender = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const g = tiny();
    g.rng = seed;
    place(g, 1, 1); // nation 1 attacks province 1, owned by nation 0
    place(g, 0, 1);
    g.provinces[1].morale = 100;
    setup(g);
    const total = (i: number) => Object.values(g.armies[i].hp).reduce((a, b) => a + b, 0);
    const before = [total(0), total(1)];
    step(g);
    lostDefender += before[0] - total(0);
    lostAttacker += before[1] - total(1);
  }
  return [lostAttacker / 30, lostDefender / 30];
}

test('artillery hits harder than infantry when attacking', () => {
  const [, infantry] = duel(() => {});
  const [, artillery] = duel((g) => (g.armies[1].hp = { ...noUnits(), infantry: 0, cavalry: 0, artillery: 40, armored: 0 }));
  expect(infantry).toBeGreaterThan(8);
  expect(infantry).toBeLessThan(12);
  // its strength is two and a half times theirs, and it is good against infantry
  expect(artillery).toBeGreaterThan(33);
  expect(artillery).toBeLessThan(42);
});

test('cavalry is strong in attack and weak when defending its own province', () => {
  const [, attacking] = duel((g) => (g.armies[1].hp = { ...noUnits(), infantry: 0, cavalry: 50, artillery: 0, armored: 0 }));
  const [defending] = duel((g) => (g.armies[0].hp = { ...noUnits(), infantry: 0, cavalry: 50, artillery: 0, armored: 0 }));
  expect(attacking).toBeGreaterThan(13);
  expect(attacking).toBeLessThan(17);
  expect(defending).toBeGreaterThan(3);
  expect(defending).toBeLessThan(7);
});

test('a fortress spares its owner 40 percent of the damage, on top of the terrain', () => {
  const [, open] = duel(() => {});
  const [, fort] = duel((g) => (g.provinces[1].buildings = ['fortress']));
  const [, fortInForest] = duel((g) => {
    g.provinces[1].buildings = ['fortress'];
    g.provinces[1].terrain = 'forest';
  });
  expect(fort / open).toBeGreaterThan(0.5);
  expect(fort / open).toBeLessThan(0.7);
  expect(fortInForest / open).toBeLessThan(0.5);
  const [attackerOpen] = duel(() => {});
  const [attackerFort] = duel((g) => (g.provinces[1].buildings = ['fortress']));
  expect(attackerFort).toBe(attackerOpen);
});

test('an army moves at the pace of its slowest unit type', () => {
  const g = tiny();
  const a = g.armies[0];
  a.hp = { ...noUnits(), infantry: 0, cavalry: 10, artillery: 0, armored: 10 };
  expect(armySpeed(a)).toBe(21000);
  a.hp = { ...noUnits(), infantry: 10, cavalry: 10, artillery: 10, armored: 10 };
  expect(armySpeed(a)).toBe(8000);
  a.hp = { ...noUnits(), infantry: 0, cavalry: 0, artillery: 0, armored: 20 };
  expect(armySpeed(a)).toBe(30000);
});

import { setRelation } from '../../src/sim/relations';

test('a third nation at peace with both sides stands aside: free to move, unhurt, not named in the battle', () => {
  const g = tiny();
  g.nations.push({ ...g.nations[1], id: 2, name: 'Tredje' });
  g.armies.push({ id: 2, owner: 2, hp: { ...noUnits(), infantry: 50, cavalry: 0, artillery: 0, armored: 0 }, at: 1, path: [], progressM: 0, inBattle: false });
  g.nextArmyId = 3;
  allAtWar(g);
  setRelation(g, 0, 2, 'passage');
  setRelation(g, 1, 2, 'peace');
  place(g, 0, 1);
  place(g, 1, 1);
  for (let i = 0; i < 7; i++) step(g);
  const third = g.armies.find((a) => a.owner === 2)!;
  expect(third.inBattle).toBe(false);
  expect(third.hp.infantry).toBe(50);
  expect(g.events.filter((e) => e.type === 'battle').map((e) => (e as { nations: number[] }).nations)).toEqual([[0, 1]]);
  expect(applyOrder(g, { type: 'move', nation: 2, army: third.id, to: 0 }).ok).toBe(true);
});
