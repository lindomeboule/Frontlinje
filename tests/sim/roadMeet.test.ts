import { expect, test } from 'vitest';
import { applyOrder, noUnits, SPEED_M_PER_STEP, step, type Army, type GameState } from '../../src/sim';
import { tiny } from './helpers';

/** nation 0 and 1 at war, with the road 1–2 (30 km) between them */
function road(a: Partial<Army>, b: Partial<Army>): GameState {
  const g = tiny();
  g.provinces[1].owner = 0;
  g.provinces[2].owner = 1;
  Object.assign(g.armies[0], { at: 1, path: [2], routes: ['road'], progressM: 0 }, a);
  Object.assign(g.armies[1], { at: 2, path: [1], routes: ['road'], progressM: 0 }, b);
  return g;
}
const fights = (g: GameState) => g.events.some((e) => e.type === 'battle');

test('two who march toward each other always meet, wherever on the road they are', () => {
  for (let a = 0; a < 30000; a += 1500)
    for (let b = 0; a + b < 30000; b += 1500) {
      const g = road({ progressM: a }, { progressM: b });
      for (let i = 0; i < 4 && !fights(g); i++) step(g);
      expect(fights(g), `${a} and ${b}`).toBe(true);
      expect(g.armies.map((x) => [x.at, x.path[0]])).toEqual([[1, 2], [2, 1]]); // on the road, not past each other
    }
});

test('one that leaves the town as the enemy is about to enter it meets it on the road', () => {
  const g = road({ progressM: 29000 }, { path: [], routes: [] });
  applyOrder(g, { type: 'move', nation: 1, army: 1, to: 1 });
  step(g);
  expect(g.armies.every((a) => a.inBattle)).toBe(true);
  expect(g.armies[0].at).toBe(1);
});

test('a short road that both could walk in one step', () => {
  const g = road({}, {});
  for (const [x, y] of [[1, 2], [2, 1]]) g.provinces[x].neighbors.find((n) => n.to === y)!.km = 8;
  step(g);
  expect(g.armies.every((a) => a.inBattle)).toBe(true);
});

test('cavalry that comes up behind marching infantry fights it; the same pace never catches up', () => {
  const g = road({ hp: { ...noUnits(), infantry: 50 }, progressM: 9000 }, { at: 1, path: [2], hp: { ...noUnits(), cavalry: 60 } });
  g.provinces[2].owner = 0;
  expect(SPEED_M_PER_STEP.cavalry).toBeGreaterThan(SPEED_M_PER_STEP.infantry);
  step(g);
  expect(g.armies.every((a) => a.inBattle)).toBe(true);
  const same = road({ progressM: 9000 }, { at: 1, path: [2] });
  same.provinces[2].owner = 0;
  step(same);
  expect(same.armies.some((a) => a.inBattle)).toBe(false);
});

test('at peace they pass, unless one of them comes to attack', () => {
  const g = road({ progressM: 25000 }, { progressM: 25000 });
  g.relations = ['peace'];
  g.armies[0].sneak = [1];
  g.armies[1].sneak = [0];
  step(g);
  expect(g.relations).toEqual(['war']);
  expect(g.armies.every((a) => a.at === 1 ? a.path[0] === 2 : a.path[0] === 1)).toBe(true);
  const h = road({ progressM: 5000 }, { progressM: 5000 });
  h.relations = ['alliance'];
  for (let i = 0; i < 5; i++) step(h);
  expect(fights(h)).toBe(false);
});

test('a country that loses its last province loses all its troops, wherever they are', () => {
  const g = tiny();
  for (const p of g.provinces) p.owner = 0;
  g.provinces[3].owner = 1;
  g.nations[1].capital = 3;
  const men = (id: number, owner: number, at: number, path: number[] = []): Army => ({ id, owner, hp: { ...noUnits(), infantry: 50 }, at, path, progressM: 0, inBattle: false });
  g.armies = [men(0, 0, 3), men(1, 1, 1, [2])];
  g.armies[1].hp.cavalry = 24;
  step(g);
  expect(g.provinces[3].owner).toBe(0);
  expect(g.nations[1].alive).toBe(false);
  expect(g.armies.map((a) => a.owner)).toEqual([0]);
});
