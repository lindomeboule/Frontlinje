import { noUnits } from '../../src/sim';
import { resolveCombat } from '../../src/sim/combat';
import { moveArmies, stepM, trackSpeed } from '../../src/sim/movement';
import { applyOrder } from '../../src/sim/orders';
import { bridged } from '../../src/sim/rivers';
import type { Army, GameState } from '../../src/sim/types';
import { viewFor } from '../../src/sim/view';
import { tiny } from './helpers';

/** Army 0 alone on own land; the edge 0–1 is a river (both ways) when asked, and a track too when asked. */
function lone(opts: { river?: boolean; track?: boolean } = {}): GameState {
  const g = tiny();
  for (const p of g.provinces) p.owner = 0;
  g.armies = [g.armies[0]];
  for (const [x, y] of [[0, 1], [1, 0]]) {
    const e = g.provinces[x].neighbors.find((n) => n.to === y)!;
    if (opts.river) e.river = true;
    if (opts.track) e.track = true;
  }
  return g;
}
function set(a: Army, hp: Partial<Army['hp']>): void {
  a.hp = { ...noUnits(), ...hp };
}
function stepsToArrive(g: GameState): number {
  let n = 0;
  while (g.armies[0].path.length && n < 100000) {
    moveArmies(g);
    expect(g.armies[0].progressM).toBeGreaterThanOrEqual(0);
    n++;
  }
  return n;
}

test('a river step takes half as long again', () => {
  const g = lone({ river: true });
  g.armies[0].path = [1];
  expect(stepsToArrive(g)).toBe(Math.ceil(45000 / 10500));
  const dry = lone();
  dry.armies[0].path = [1];
  expect(stepsToArrive(dry)).toBe(Math.ceil(30000 / 10500));
});

test('engineers bridge the river', () => {
  const ok = lone({ river: true });
  set(ok.armies[0], { infantry: 90, engineer: 8 });
  expect(bridged(ok.armies[0])).toBe(true);
  ok.armies[0].path = [1];
  expect(stepsToArrive(ok)).toBe(Math.ceil(30000 / 10500));
  const big = lone({ river: true });
  set(big.armies[0], { infantry: 100, engineer: 8 });
  expect(bridged(big.armies[0])).toBe(false);
  big.armies[0].path = [1];
  expect(stepsToArrive(big)).toBe(Math.ceil(45000 / 10500));
});

test('mountain troops keep road pace on a track', () => {
  const g = lone({ track: true });
  set(g.armies[0], { mountain: 50 });
  g.armies[0].path = [1];
  g.armies[0].routes = ['track'];
  expect(trackSpeed(g.armies[0])).toBe(10500);
  expect(stepsToArrive(g)).toBe(Math.ceil(30000 / 10500));
  const mixed = lone({ track: true });
  set(mixed.armies[0], { mountain: 50, infantry: 10 });
  mixed.armies[0].path = [1];
  mixed.armies[0].routes = ['track'];
  expect(trackSpeed(mixed.armies[0])).toBe(5250);
  expect(stepsToArrive(mixed)).toBe(Math.ceil(30000 / 5250));
});

test('turning back on a river step goes back the way it came', () => {
  const g = lone({ river: true });
  g.armies[0].path = [1];
  g.armies[0].progressM = 15000;
  applyOrder(g, { type: 'turnBack', nation: 0, army: 0 });
  expect(g.armies[0].at).toBe(1);
  expect(stepsToArrive(g)).toBe(Math.ceil(15000 / 10500));
  expect(g.armies[0].at).toBe(0);
});

test('losing engineers mid-crossing never strands the army', () => {
  const g = lone({ river: true });
  const a = g.armies[0];
  set(a, { infantry: 90, engineer: 10 });
  a.path = [1];
  a.progressM = 29000;
  expect(stepM(g, a, 0, 1, 'road')).toBe(30000);
  a.hp.engineer = 0;
  expect(stepM(g, a, 0, 1, 'road')).toBe(45000);
  expect(stepsToArrive(g)).toBeLessThanOrEqual(Math.ceil(16000 / 10500) + 1);
  expect(a.at).toBe(1);
});

test('armies meeting on a river road meet when their shares add up', () => {
  const g = tiny();
  const x = g.armies[0];
  const y = g.armies[1];
  for (const [p, q] of [[0, 1], [1, 0]]) g.provinces[p].neighbors.find((n) => n.to === q)!.river = true;
  set(x, { infantry: 90, engineer: 10 }); // bridged: step 30000
  set(y, { infantry: 50 }); // not bridged: step 45000
  x.at = 0; x.path = [1];
  y.at = 1; y.path = [0];
  x.progressM = 15000; // half of its step
  y.progressM = 22000; // just under half of its
  resolveCombat(g);
  expect(x.inBattle).toBe(false);
  y.progressM = 22500;
  resolveCombat(g);
  expect(x.inBattle).toBe(true);
  expect(y.inBattle).toBe(true);
});

test('a track is hidden until three quarters of its river length', () => {
  const g2 = tiny();
  g2.armies.pop();
  for (const [p, q] of [[0, 1], [1, 0]]) {
    const e = g2.provinces[p].neighbors.find((n) => n.to === q)!;
    e.track = true;
    e.river = true;
  }
  const a = g2.armies[0];
  a.path = [1];
  a.routes = ['track'];
  a.progressM = Math.floor(45000 * 0.74);
  expect(viewFor(g2, 1).armies.find((v) => v.id === 0)).toBeUndefined();
  a.progressM = Math.ceil(45000 * 0.75);
  expect(viewFor(g2, 1).armies.find((v) => v.id === 0)).toBeDefined();
});
