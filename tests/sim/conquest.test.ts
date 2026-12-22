import { CONQUERED_MORALE, STEPS_PER_DAY } from '../../src/sim/balance';
import { step } from '../../src/sim/step';
import { unitCount } from '../../src/sim/types';
import { place, tiny } from './helpers';

/** tiny() with two more provinces for nation 1 (0–1–2–3–4–5), so one conquest does not end the game */
function five() {
  const g = tiny();
  for (const id of [4, 5]) {
    g.provinces.push({ ...g.provinces[3], id, name: 'P' + id, center: [id * 30, 0], neighbors: [{ to: id - 1, km: 30 }], owner: 1 });
    g.provinces[id - 1].neighbors.push({ to: id, km: 30 });
  }
  return g;
}

test('army standing alone in an enemy province takes it', () => {
  const g = five();
  g.armies = g.armies.filter((a) => a.id === 0);
  place(g, 0, 2);
  step(g);
  expect(g.provinces[2]).toMatchObject({ owner: 0, morale: CONQUERED_MORALE });
  expect(g.events.at(-1)).toMatchObject({ type: 'conquered', nation: 0, from: 1, province: 2 });
  expect(g.winner).toBeNull();
});

test('no conquest while a defender is fighting', () => {
  const g = five();
  place(g, 0, 2);
  place(g, 1, 2);
  step(g);
  expect(g.provinces[2].owner).toBe(1);
});

test('an army marching through does not conquer', () => {
  const g = five();
  g.armies = g.armies.filter((a) => a.id === 0);
  place(g, 0, 2);
  g.armies[0].path = [3];
  step(g);
  expect(g.provinces[2].owner).toBe(1);
});

test('losing the capital moves it to the remaining province with the highest morale', () => {
  const g = five();
  g.armies = g.armies.filter((a) => a.id === 0);
  g.provinces[2].morale = 40;
  g.provinces[4].morale = 70;
  g.provinces[5].morale = 60;
  place(g, 0, 3);
  step(g);
  expect(g.nations[1]).toMatchObject({ capital: 4, alive: true });
});

test('losing everything eliminates the nation and removes its armies', () => {
  const g = five();
  g.provinces[2].owner = g.provinces[4].owner = g.provinces[5].owner = 0;
  place(g, 1, 4); // nation 1 army away from its last province
  place(g, 0, 3);
  step(g);
  expect(g.nations[1].alive).toBe(false);
  expect(g.armies.map((a) => a.owner)).toEqual([0]);
  expect(g.events.some((e) => e.type === 'eliminated' && e.nation === 1)).toBe(true);
});

test('owning 60 percent wins and freezes the game', () => {
  const g = tiny();
  g.armies = g.armies.filter((a) => a.id === 0);
  place(g, 0, 2);
  step(g); // 3 of 4 provinces
  expect(g.winner).toBe(0);
  expect(g.events.at(-1)).toMatchObject({ type: 'victory', nation: 0 });
  const t = g.tick;
  step(g);
  expect(g.tick).toBe(t);
});

test('morale recovers every day up to the cap', () => {
  const g = tiny();
  g.relations = ['peace'];
  g.provinces[1].morale = 25;
  g.provinces[2].morale = 78;
  for (let i = 0; i < STEPS_PER_DAY; i++) step(g);
  expect(g.provinces[1].morale).toBe(30);
  expect(g.provinces[2].morale).toBe(80);
  expect(g.provinces[0].morale).toBe(80);
});
