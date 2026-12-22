import { UNIT_HP } from '../../src/sim/balance';
import { noUnits } from '../../src/sim';
import { armyStrength, resolveCombat, type Battle } from '../../src/sim/combat';
import { moveArmies } from '../../src/sim/movement';
import type { Army, GameState, Terrain } from '../../src/sim/types';
import { deserialize } from '../../src/app/save';
import { tiny } from './helpers';

function set(a: Army, hp: Partial<Army['hp']>): void {
  a.hp = { ...noUnits(), ...hp };
}
/** Army 0 (nation 0) stands in province 2 (nation 1's land) and fights there; 10 infantry units, `kind` overrides. */
function field(terrain: Terrain = 'plain'): { g: GameState; battle: Battle; army: Army } {
  const g = tiny();
  g.provinces[2].terrain = terrain;
  const army = g.armies[0];
  army.at = 2;
  const battle: Battle = { province: 2, inProvince: true, armies: [army, g.armies[1]] };
  return { g, battle, army };
}
const hp = (units: number) => units * 10; // infantry, mountain troops and ships have 10 each

test('a river crossing weakens the first three rounds', () => {
  const { g, battle, army } = field();
  set(army, { infantry: hp(10) });
  const plain = armyStrength(g, battle, army, false);
  expect(plain).toBe(20);
  army.riverRounds = 3;
  expect(armyStrength(g, battle, army, false)).toBe(15);
  // resolve three rounds from the real loop: the flag counts down and then is gone
  g.armies[1].at = 2;
  g.armies[1].hp = { ...noUnits(), infantry: hp(500) };
  army.hp = { ...noUnits(), infantry: hp(500) };
  army.inBattle = true;
  g.armies[1].inBattle = true;
  for (let hour = 0; hour < 3; hour++) {
    expect(army.riverRounds).toBe(3 - hour);
    g.tick = hour * 6;
    resolveCombat(g);
  }
  expect(army.riverRounds).toBeUndefined();
  expect(armyStrength(g, battle, army, false)).toBe(Math.ceil(army.hp.infantry / 10) * 2);
});

test('engineers cross without the penalty', () => {
  const g = tiny();
  for (const p of g.provinces) p.owner = 0;
  g.armies = [g.armies[0]];
  for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((n) => n.to === y)!.river = true;
  set(g.armies[0], { infantry: hp(90), engineer: hp(10) });
  g.armies[0].path = [1];
  for (let i = 0; i < 200 && g.armies[0].path.length; i++) moveArmies(g);
  expect(g.armies[0].at).toBe(1);
  expect(g.armies[0].riverRounds).toBeUndefined();
});

test('an army that is not bridged gets the rounds on arrival, and loses them when nobody is there', () => {
  const g = tiny();
  for (const p of g.provinces) p.owner = 0;
  g.armies = [g.armies[0]];
  for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((n) => n.to === y)!.river = true;
  g.armies[0].path = [1];
  for (let i = 0; i < 200 && g.armies[0].path.length; i++) moveArmies(g);
  expect(g.armies[0].riverRounds).toBe(3);
  // nobody to fight: the first resolution at the hour clears it
  g.tick = 0;
  resolveCombat(g);
  expect(g.armies[0].riverRounds).toBeUndefined();
});

test('the penalty is dropped when nobody is there', () => {
  const g = tiny();
  for (const p of g.provinces) p.owner = 0;
  for (const [x, y] of [[1, 2], [2, 1]]) g.provinces[x].neighbors.find((n) => n.to === y)!.river = true;
  g.armies = [g.armies[0]];
  g.armies[0].at = 1;
  g.armies[0].path = [2];
  for (let i = 0; i < 200 && g.armies[0].path.length; i++) moveArmies(g);
  g.tick = 0;
  resolveCombat(g); // an empty province: the flag goes at once
  expect(g.armies[0].riverRounds).toBeUndefined();
  // an enemy now arrives and attacks next hour: full strength
  g.armies.push({ id: 9, owner: 1, hp: { ...noUnits(), infantry: hp(10) }, at: 2, path: [], progressM: 0, inBattle: false });
  const battle: Battle = { province: 2, inProvince: true, armies: [g.armies[0], g.armies[1]] };
  expect(armyStrength(g, battle, g.armies[0], false)).toBe(Math.ceil(g.armies[0].hp.infantry / 10) * 2);
});

test("mountain troops: twice as strong in mountains (and half again against infantry there), nearly so in forest, minus a quarter on plain", () => {
  const expected: Record<Terrain, number> = { mountain: 59, forest: 39, plain: 16, coast: 22 };
  for (const t of Object.keys(expected) as Terrain[]) {
    const { g, battle, army } = field(t);
    set(army, { mountain: hp(10) });
    expect(armyStrength(g, battle, army, false)).toBe(expected[t]);
  }
  const { g, army } = field('mountain');
  set(army, { mountain: hp(10) });
  expect(armyStrength(g, { province: 1, inProvince: false, armies: [army] }, army, false)).toBe(22);
});

test("the terrain bonus is only the mountain troops' share", () => {
  const { g, battle, army } = field('mountain');
  set(army, { mountain: hp(5), infantry: hp(5) });
  expect(armyStrength(g, battle, army, false)).toBe(39);
});

test('mountain troops get the terrain on defence too', () => {
  const { g, battle, army } = field('forest');
  set(army, { mountain: hp(10) });
  expect(armyStrength(g, battle, army, true)).toBe(39);
});

test('engineers are half infantry and ships do not fight on land', () => {
  const { g, battle, army } = field();
  set(army, { engineer: 10 * UNIT_HP.engineer });
  expect(armyStrength(g, battle, army, false)).toBe(10);
  set(army, { ship: hp(10) });
  expect(armyStrength(g, battle, army, false)).toBe(0);
});

test('ships take no damage while land units stand, and go down with a destroyed army', () => {
  const g = tiny();
  g.armies[0].at = 2;
  set(g.armies[0], { infantry: 10, ship: 20 });
  set(g.armies[1], { infantry: 500 });
  g.armies[1].at = 2;
  g.armies[0].inBattle = g.armies[1].inBattle = true;
  g.tick = 0;
  for (let i = 0; i < 50 && g.armies.some((a) => a.id === 0); i++) {
    const a = g.armies.find((x) => x.id === 0)!;
    const shipsBefore = a.hp.ship;
    if (a.hp.infantry > 0) {
      resolveCombat(g);
      if (a.hp.infantry > 0) expect(a.hp.ship).toBe(shipsBefore);
    } else break;
  }
  expect(g.armies.some((a) => a.id === 0)).toBe(false);
});

test('ships alone are destroyed in a land battle', () => {
  const g = tiny();
  g.armies[0].at = 3; // the enemy's own province, where its army stands
  set(g.armies[0], { ship: 20 });
  g.tick = 0;
  resolveCombat(g);
  expect(g.armies.some((a) => a.id === 0)).toBe(false);
});

test('riverRounds is accepted by the save check', () => {
  const g = tiny();
  g.armies[0].riverRounds = 2;
  expect(() => deserialize(JSON.stringify(g))).not.toThrow();
  g.armies[0].riverRounds = 4;
  expect(() => deserialize(JSON.stringify(g))).toThrow();
});

test('the penalty is dropped at once when nobody is there, not at the next hour', () => {
  const g = tiny();
  for (const p of g.provinces) p.owner = 0;
  g.armies = [g.armies[0]];
  g.armies[0].at = 1;
  g.armies[0].riverRounds = 3;
  g.tick = 2; // not an hour tick
  resolveCombat(g);
  expect(g.armies[0].riverRounds).toBeUndefined();
  // an enemy arrives at tick 3 and meets full strength
  g.armies.push({ id: 9, owner: 1, hp: { ...noUnits(), infantry: hp(10) }, at: 1, path: [], progressM: 0, inBattle: false });
  g.tick = 3;
  resolveCombat(g);
  const battle: Battle = { province: 1, inProvince: true, armies: [g.armies[0], g.armies[1]] };
  expect(armyStrength(g, battle, g.armies[0], true)).toBe(Math.ceil(g.armies[0].hp.infantry / 10) * 2);
});

test('surprise and the river penalty stack, each floored', () => {
  const { g, battle, army } = field();
  set(army, { infantry: hp(10) });
  army.surprise = true;
  army.riverRounds = 2;
  expect(armyStrength(g, battle, army, false)).toBe(18); // 20 -> 25 -> 18
});

test('an army crossing into a defended province fights at 75 % for three rounds, then in full', () => {
  const g = tiny();
  for (const [x, y] of [[1, 2], [2, 1]]) g.provinces[x].neighbors.find((n) => n.to === y)!.river = true;
  const [att, def] = g.armies;
  set(att, { infantry: hp(500) });
  set(def, { infantry: hp(500) });
  att.at = 1;
  att.path = [2];
  def.at = 2;
  for (let i = 0; i < 400 && att.path.length; i++) moveArmies(g);
  expect(att.at).toBe(2);
  expect(att.riverRounds).toBe(3);
  const seen: (number | undefined)[] = [];
  const strengths: number[] = [];
  const battle: Battle = { province: 2, inProvince: true, armies: [att, def] };
  for (let hour = 0; hour < 4; hour++) {
    g.tick = hour * 6;
    seen.push(att.riverRounds);
    strengths.push(armyStrength(g, battle, att, false) / Math.ceil(att.hp.infantry / 10));
    resolveCombat(g);
  }
  expect(seen).toEqual([3, 2, 1, undefined]);
  expect(strengths.map((s) => Math.round(s * 100) / 100)).toEqual([1.5, 1.5, 1.5, 2]);
});
