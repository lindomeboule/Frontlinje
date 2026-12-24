import { expect, test } from 'vitest';
import { applyOrder, noUnits, step, type Army, type GameState } from '../../src/sim';
import { deserialize, serialize } from '../../src/app/save';
import { tiny } from './helpers';

/** armies of the player with so many of each kind, all standing in province 0 */
function town(...hps: Partial<Army['hp']>[]): GameState {
  const g = tiny();
  g.nations[0].isHuman = true;
  for (const p of g.provinces) p.owner = 0;
  g.armies = hps.map((hp, id) => ({ id, owner: 0, hp: { ...noUnits(), ...hp }, at: 0, path: [], progressM: 0, inBattle: false }));
  g.nextArmyId = 20;
  return g;
}
const ids = (g: GameState) => g.armies.map((a) => a.id);

test('armies of a player that stand in one town become one, the biggest takes in the others', () => {
  const g = town({ infantry: 10 }, { infantry: 80 }, { cavalry: 12 });
  g.armies[1].dugIn = true;
  step(g);
  expect(g.armies).toHaveLength(1);
  expect(g.armies[0]).toMatchObject({ id: 1, dugIn: true, hp: { infantry: 90, cavalry: 12 } });
});

test('one that marches in joins those who stand there', () => {
  const g = town({ infantry: 80 }, { infantry: 10 });
  g.armies[1].at = 1;
  expect(applyOrder(g, { type: 'move', nation: 0, army: 1, to: 0 }).ok).toBe(true);
  step(g);
  expect(g.armies).toHaveLength(2);
  for (let i = 0; i < 20; i++) step(g);
  expect(g.armies.map((a) => a.hp.infantry)).toEqual([90]);
});

test('those split off stay apart until they have marched, also after a save', () => {
  let g = town({ infantry: 80 });
  expect(applyOrder(g, { type: 'split', nation: 0, army: 0, units: { infantry: 3 } }).ok).toBe(true);
  g = deserialize(serialize(g));
  for (let i = 0; i < 10; i++) step(g);
  expect(g.armies.map((a) => a.hp.infantry)).toEqual([50, 30]);
  const part = g.armies[1].id;
  applyOrder(g, { type: 'move', nation: 0, army: part, to: 1 });
  for (let i = 0; i < 20; i++) step(g);
  applyOrder(g, { type: 'move', nation: 0, army: part, to: 0 });
  for (let i = 0; i < 20; i++) step(g);
  expect(g.armies.map((a) => a.hp.infantry)).toEqual([80]);
});

test('two heroes, a hero alone, a train and warships keep to themselves, and so do those of the computer', () => {
  const g = town({ infantry: 80 }, { infantry: 10 }, { hero: 60 }, { train: 30 }, { destroyer: 14 });
  g.nations[0].heroes = [{ hero: 'falk', army: 0, ready: 0 }, { hero: 'orlov', army: 1, ready: 0 }];
  step(g);
  expect(ids(g)).toEqual([0, 1, 2, 3, 4]);
  const h = town({ infantry: 80 }, { infantry: 10 });
  h.nations[0].isHuman = false;
  step(h);
  expect(h.armies).toHaveLength(2);
});

test('the hero of the smaller army comes along', () => {
  const g = town({ infantry: 80 }, { infantry: 10 });
  g.nations[0].heroes = [{ hero: 'falk', army: 1, ready: 0 }];
  g.armies[1].hero = 'falk';
  step(g);
  expect(g.armies).toHaveLength(1);
  expect(g.armies[0]).toMatchObject({ id: 0, hero: 'falk' });
});
