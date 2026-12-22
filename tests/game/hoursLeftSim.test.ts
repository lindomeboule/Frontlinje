import { hoursLeft } from '../../src/game/map/marks';
import { STEPS_PER_HOUR } from '../../src/sim/balance';
import { moveArmies } from '../../src/sim/movement';
import { viewFor } from '../../src/sim';
import { noUnits } from '../../src/sim';
import { applyOrder } from '../../src/sim/orders';
import type { GameState } from '../../src/sim/types';
import { tiny } from '../sim/helpers';

// hoursLeft (the phone's and the map's time left) must agree with the real march: tick moveArmies until the army has arrived.
function world(): GameState {
  const g = tiny();
  for (const p of g.provinces) p.owner = 0; // all own land: no border closes on the way, no battle
  g.armies = [g.armies[0]];
  return g;
}
function ticksToArrive(g: GameState): number {
  const a = g.armies[0];
  let n = 0;
  while (a.path.length && n < 100000) {
    moveArmies(g);
    n++;
  }
  return n;
}
function predicted(g: GameState): number {
  const v = viewFor(g, 0);
  return hoursLeft(v, v.armies[0])! * STEPS_PER_HOUR;
}
const within1 = (g: GameState) => {
  const p = predicted(g);
  const n = ticksToArrive(g);
  expect(Math.abs(n - p)).toBeLessThanOrEqual(1);
  expect(n).toBeGreaterThan(5);
};

test('hoursLeft matches the sim: a road march of two steps', () => {
  const g = world();
  g.armies[0].path = [1, 2];
  within1(g);
});

test('hoursLeft matches the sim: a track step then a road step', () => {
  const g = world();
  for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
  g.armies[0].path = [1, 2];
  g.armies[0].routes = ['track', 'road'];
  within1(g);
});

test('hoursLeft matches the sim: a railway in the province it leaves', () => {
  const g = world();
  g.provinces[0].buildings = ['railway'];
  g.armies[0].path = [1, 2];
  within1(g);
});

test('hoursLeft matches the sim: an army already part-way through its first step', () => {
  const g = world();
  const a = g.armies[0];
  a.path = [1, 2];
  a.progressM = 12345;
  within1(g);
});

test('hoursLeft matches the sim: part-way through a track step, then road', () => {
  const g = world();
  for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
  const a = g.armies[0];
  a.path = [1, 2];
  a.routes = ['track', 'road'];
  a.progressM = 9000;
  within1(g);
});

function river(g: GameState): void {
  for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((e) => e.to === y)!.river = true;
}
function track(g: GameState): void {
  for (const [x, y] of [[0, 1], [1, 0]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
}

test('hoursLeft matches the sim: a river step', () => {
  const g = world();
  river(g);
  g.armies[0].path = [1, 2];
  within1(g);
});

test('hoursLeft matches the sim: a river step with engineers', () => {
  const g = world();
  river(g);
  g.armies[0].hp = { ...noUnits(), infantry: 90, engineer: 10 };
  g.armies[0].path = [1, 2];
  within1(g);
});

test('hoursLeft matches the sim: mountain troops on a track', () => {
  const g = world();
  track(g);
  g.armies[0].hp = { ...noUnits(), mountain: 50 };
  g.armies[0].path = [1, 2];
  g.armies[0].routes = ['track', 'road'];
  within1(g);
});

test('hoursLeft matches the sim: mixed army on a track', () => {
  const g = world();
  track(g);
  river(g);
  g.armies[0].hp = { ...noUnits(), mountain: 50, infantry: 10 };
  g.armies[0].path = [1, 2];
  g.armies[0].routes = ['track', 'road'];
  within1(g);
});

test('hoursLeft matches the sim: a paved track', () => {
  const g = world();
  track(g);
  g.paved = [[0, 1]];
  g.armies[0].path = [1, 2];
  g.armies[0].routes = ['track', 'road'];
  within1(g);
  const h = world();
  track(h);
  h.paved = [[0, 1]];
  h.provinces[0].buildings = ['railway'];
  h.armies[0].path = [1, 2];
  h.armies[0].routes = ['track', 'road'];
  within1(h);
});

test('hoursLeft matches the sim: a voyage', () => {
  const g = world();
  for (const p of g.provinces) p.terrain = 'coast';
  g.provinces[0].sails = [3];
  g.provinces[3].sails = [0];
  g.armies[0].hp = { ...noUnits(), infantry: 50, ship: 10 };
  expect(applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 3 })).toEqual({ ok: true });
  within1(g);
});

test('hoursLeft matches the sim: a voyage, then a march', () => {
  const g = world();
  for (const p of g.provinces) p.terrain = 'coast';
  g.provinces[0].sails = [2];
  g.provinces[2].sails = [0];
  g.armies[0].hp = { ...noUnits(), infantry: 50, ship: 10 };
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 2 });
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 });
  g.armies[0].progressM = 5000;
  within1(g);
});
