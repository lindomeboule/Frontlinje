import { noUnits } from '../../src/sim';
import { DIG_STEPS, PAVE_STEPS } from '../../src/sim/balance';
import { MSG } from '../../src/sim/messages';
import { applyOrder } from '../../src/sim/orders';
import { moveArmies } from '../../src/sim/movement';
import { resolveConquest } from '../../src/sim/conquest';
import { step } from '../../src/sim/step';
import { isPaved } from '../../src/sim/tracks';
import type { GameState } from '../../src/sim/types';
import { viewFor } from '../../src/sim/view';
import { tiny } from './helpers';

const dig = (g: GameState) => applyOrder(g, { type: 'dig', nation: 0, army: 0 });
const pave = (g: GameState, to: number) => applyOrder(g, { type: 'pave', nation: 0, army: 0, to });
function addTrack(g: GameState, a: number, b: number): void {
  for (const [x, y] of [[a, b], [b, a]]) g.provinces[x].neighbors.find((e) => e.to === y)!.track = true;
}
/** nation 0's army with 10 engineers stands alone in province 0 */
function lone(): GameState {
  const g = tiny();
  g.armies.pop();
  g.armies[0].hp = { ...noUnits(), infantry: 500, engineer: 100 };
  return g;
}
const run = (g: GameState, n: number) => {
  for (let i = 0; i < n; i++) step(g);
};

test('digging in takes a day', () => {
  const g = lone();
  expect(dig(g)).toEqual({ ok: true });
  expect(g.armies[0].work).toEqual({ kind: 'dig', done: DIG_STEPS });
  run(g, DIG_STEPS - 1);
  expect(g.provinces[0].fieldworks).toBeUndefined();
  run(g, 1);
  expect(g.provinces[0].fieldworks).toBe(true);
  expect(g.armies[0].work).toBeUndefined();
});

test('dig refusals', () => {
  const g = lone();
  g.armies[0].hp = { ...noUnits(), infantry: 50 };
  expect(dig(g)).toEqual({ ok: false, reason: MSG.noEngineers });
  g.armies[0].hp.engineer = 10;
  g.armies[0].at = 2; // an enemy province
  expect(dig(g)).toEqual({ ok: false, reason: MSG.cantDigHere });
  g.armies[0].at = 0;
  expect(dig(g)).toEqual({ ok: true });
  run(g, DIG_STEPS);
  expect(dig(g)).toEqual({ ok: false, reason: MSG.alreadyDugIn });
  const m = lone();
  applyOrder(m, { type: 'move', nation: 0, army: 0, to: 1 });
  expect(dig(m)).toEqual({ ok: false, reason: MSG.armyMustStand });
  expect(m.armies[0].work).toBeUndefined();
});

test('an ally may be helped: digging in is allowed in an ally\'s province', () => {
  const g = lone();
  g.nations.push({ ...g.nations[1], id: 2, name: 'Två', capital: 3 });
  g.relations = ['war', 'alliance', 'war'];
  g.peaceMade = [-1, -1, -1];
  g.opinion = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  g.provinces[1].owner = 2;
  g.armies[0].at = 1;
  expect(dig(g)).toEqual({ ok: true });
});

test('moving off stops the digging', () => {
  const g = lone();
  dig(g);
  run(g, 50);
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 })).toEqual({ ok: true });
  expect(g.armies[0].work).toBeUndefined();
  run(g, DIG_STEPS);
  expect(g.provinces[0].fieldworks).toBeUndefined();
  expect(g.provinces[1].fieldworks).toBeUndefined();
});

test('a new order replaces the old work', () => {
  const g = lone();
  addTrack(g, 0, 1);
  dig(g);
  run(g, 10);
  pave(g, 1);
  expect(g.armies[0].work).toEqual({ kind: 'pave', to: 1, done: 10 + PAVE_STEPS });
  run(g, DIG_STEPS);
  expect(g.provinces[0].fieldworks).toBeUndefined();
});

test('work ends when the engineers are gone, or the province is lost', () => {
  const g = lone();
  dig(g);
  run(g, 20);
  g.armies[0].hp.engineer = 0;
  run(g, DIG_STEPS);
  expect(g.provinces[0].fieldworks).toBeUndefined();
  expect(g.armies[0].work).toBeUndefined();
  const h = lone();
  dig(h);
  h.provinces[0].owner = 1; // another nation's land by the time it is due (at peace, so it is not taken)
  h.relations = ['peace'];
  run(h, DIG_STEPS);
  expect(h.provinces[0].fieldworks).toBeUndefined();
});

/** damage nation 0 takes defending province 1 against 500 infantry, over 30 seeds */
function lost(setup: (g: GameState) => void): number {
  let total = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const g = tiny();
    g.rng = seed;
    for (const a of g.armies) a.hp = { ...noUnits(), infantry: 1000 };
    g.armies[0].at = 1;
    g.armies[1].at = 1;
    g.provinces[1].morale = 100;
    setup(g);
    const before = g.armies[0].hp.infantry;
    step(g);
    total += before - g.armies[0].hp.infantry;
  }
  return total;
}

test('field works cut damage by a quarter, a fortress counts instead', () => {
  const open = lost(() => {});
  const works = lost((g) => (g.provinces[1].fieldworks = true));
  const fort = lost((g) => (g.provinces[1].buildings = ['fortress']));
  const both = lost((g) => {
    g.provinces[1].fieldworks = true;
    g.provinces[1].buildings = ['fortress'];
  });
  expect(works / open).toBeGreaterThan(0.72);
  expect(works / open).toBeLessThan(0.78);
  expect(fort / open).toBeGreaterThan(0.58);
  expect(fort / open).toBeLessThan(0.62);
  expect(both).toBe(fort);
});

test('field works go with the province', () => {
  const g = tiny();
  g.provinces[2].fieldworks = true;
  g.armies = [g.armies[0]];
  g.armies[0].at = 2;
  resolveConquest(g);
  expect(g.provinces[2].owner).toBe(0);
  expect(g.provinces[2].fieldworks).toBeUndefined();
});

test('paving a track takes three days', () => {
  const g = lone();
  addTrack(g, 0, 1);
  expect(pave(g, 1)).toEqual({ ok: true });
  run(g, PAVE_STEPS - 1);
  expect(g.paved ?? []).toEqual([]);
  run(g, 1);
  expect(g.paved).toEqual([[0, 1]]);
  expect(isPaved(g.paved, 1, 0)).toBe(true);
  expect(g.armies[0].work).toBeUndefined();
});

test('paved pairs are kept sorted, without duplicates', () => {
  const g = lone();
  addTrack(g, 0, 1);
  addTrack(g, 1, 2);
  g.paved = [[1, 2]];
  g.armies[0].at = 1;
  g.provinces[1].owner = 0;
  pave(g, 0);
  run(g, PAVE_STEPS);
  expect(g.paved).toEqual([[0, 1], [1, 2]]);
});

test('pave refusals', () => {
  const g = lone();
  expect(pave(g, 1)).toEqual({ ok: false, reason: MSG.noTrack });
  expect(pave(g, 9)).toEqual({ ok: false, reason: MSG.noTrack });
  addTrack(g, 0, 1);
  g.paved = [[0, 1]];
  expect(pave(g, 1)).toEqual({ ok: false, reason: MSG.alreadyPaved });
  g.armies[0].hp.engineer = 0;
  g.paved = [];
  expect(pave(g, 1)).toEqual({ ok: false, reason: MSG.noEngineers });
  expect(g.armies[0].work).toBeUndefined();
});

function marchOn(g: GameState): number {
  applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
  let n = 0;
  // moveArmies alone: a battle round would spend the surprise before we look
  while (g.armies[0].path.length && n < 5000) {
    moveArmies(g);
    n++;
  }
  return n;
}

test('a paved track has road pace, no railway, no hiding, no surprise', () => {
  const road = lone();
  applyOrder(road, { type: 'move', nation: 0, army: 0, to: 1 });
  let roadSteps = 0;
  while (road.armies[0].path.length) {
    moveArmies(road);
    roadSteps++;
  }

  const unpaved = lone();
  addTrack(unpaved, 0, 1);
  expect(marchOn(unpaved)).toBeGreaterThan(roadSteps + 5);

  const paved = lone();
  addTrack(paved, 0, 1);
  paved.paved = [[0, 1]];
  expect(marchOn(paved)).toBe(roadSteps);
  expect(paved.armies[0].surprise).toBeUndefined();

  const rail = lone();
  addTrack(rail, 0, 1);
  rail.paved = [[0, 1]];
  rail.provinces[0].buildings = ['railway'];
  expect(marchOn(rail)).toBe(roadSteps);

  // an unpaved track arrival is a surprise, as before
  expect(unpaved.armies[0].surprise).toBe(true);
});

test('an enemy sees an army on a paved track from the first step', () => {
  const make = (paved: boolean) => {
    const g = lone();
    addTrack(g, 0, 1);
    if (paved) g.paved = [[0, 1]];
    applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1, tracks: true });
    g.armies[0].progressM = 1000;
    return g;
  };
  expect(viewFor(make(false), 1).armies.find((a) => a.id === 0)).toBeUndefined();
  expect(viewFor(make(true), 1).armies.find((a) => a.id === 0)).toBeDefined();
});

test('the view: paved is public, work is friends\' only, field works show only where the viewer sees', () => {
  const g = tiny();
  g.armies[0].hp = { ...noUnits(), infantry: 50, engineer: 10 };
  g.armies[1].hp = { ...noUnits(), infantry: 50, engineer: 10 };
  g.paved = [[0, 1]];
  g.provinces[2].fieldworks = true; // next to nation 0's land: seen
  g.provinces[3].fieldworks = true; // out of sight of nation 0
  g.armies[0].work = { kind: 'dig', done: 99 };
  g.armies[1].work = { kind: 'dig', done: 99 };
  const v = viewFor(g, 0);
  expect(v.paved).toEqual([[0, 1]]);
  expect(v.provinces[2].visible).toBe(true);
  expect(v.provinces[2].fieldworks).toBe(true);
  expect(v.provinces[3].visible).toBe(false);
  expect('fieldworks' in v.provinces[3]).toBe(false);
  expect(v.armies.find((a) => a.id === 0)!.work).toEqual({ kind: 'dig', done: 99 });
  // the view is a copy: changing it does not change the game
  v.paved[0][0] = 7;
  expect(g.paved).toEqual([[0, 1]]);
  g.armies[1].at = 1; // an enemy engineer army standing in sight shows no orders
  expect(viewFor(g, 0).armies.find((a) => a.id === 1)!.work).toBeUndefined();
});
