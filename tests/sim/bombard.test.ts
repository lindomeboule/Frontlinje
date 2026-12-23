import { noUnits } from '../../src/sim';
import { BOMBARD_MORALE, BUILDING_STEPS, STEPS_PER_HOUR } from '../../src/sim/balance';
import { MSG } from '../../src/sim/messages';
import { moveArmies } from '../../src/sim/movement';
import { applyOrder } from '../../src/sim/orders';
import { setRelation } from '../../src/sim/relations';
import { bombardReason, resolveBombard, seaReach } from '../../src/sim/sea';
import { step } from '../../src/sim/step';
import { viewFor } from '../../src/sim/view';
import type { GameState, Province } from '../../src/sim/types';
import { tiny } from './helpers';

// provinces: 0 own coast (the fleet), 1 enemy coast 250 km away (A), 2 enemy coast 400 km away (B), 3 inland enemy,
// 4 coast of a nation at peace, 5 enemy coast 100 km away but not in 0's reach
const A = 1, B = 2, INLAND = 3, PEACE = 4, OUT = 5;

function seaMap(): GameState {
  const g = tiny();
  const xs = [0, 250, 400, 100, 200, 100];
  const owners = [0, 1, 1, 1, 2, 1];
  const sails: Record<number, number[]> = { 0: [A, B, PEACE], [A]: [0, B], [B]: [0, A] };
  g.provinces = xs.map((x, id): Province => ({
    id,
    name: `S${id}`,
    center: [x, id === OUT ? 50 : 0],
    polygon: [[x - 15, -15], [x + 15, -15], [x + 15, 15], [x - 15, 15]],
    neighbors: [],
    terrain: id === INLAND ? 'plain' : 'coast',
    owner: owners[id],
    morale: 80,
    resource: 'food',
    buildings: [],
    construction: null,
    recruiting: null,
    ...(sails[id] ? { sails: sails[id] } : {}),
  }));
  g.nations.push({ ...g.nations[1], id: 2, name: 'Tre', capital: PEACE, stock: { ...g.nations[1].stock } });
  g.relations = ['war', 'peace', 'war']; // 0–1, 0–2, 1–2
  g.opinion = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  g.width = 500;
  g.armies = [
    { id: 0, owner: 0, hp: { ...noUnits(), infantry: 100, ship: 20, battleship: 80 }, at: 0, path: [], progressM: 0, inBattle: false },
    { id: 1, owner: 1, hp: { ...noUnits(), infantry: 100 }, at: A, path: [], progressM: 0, inBattle: false },
  ];
  g.nextArmyId = 2;
  g.tick = STEPS_PER_HOUR; // an hour tick
  return g;
}
const bombard = (g: GameState, target: number | null) => applyOrder(g, { type: 'bombard', nation: 0, army: 0, target });
const hp = (g: GameState, id: number) => g.armies.find((a) => a.id === id)?.hp.infantry;

test('bombard refusals', () => {
  const g = seaMap();
  g.armies[0].hp = { ...noUnits(), infantry: 100, ship: 20, destroyer: 14 };
  expect(bombard(g, A)).toEqual({ ok: false, reason: MSG.noBattleships });
  g.armies[0].hp = { ...noUnits(), infantry: 100, ship: 20, battleship: 80 };
  expect(bombardReason(g, g.armies[0], A)).toBeNull();
  for (const t of [INLAND, PEACE, B, OUT, 0]) expect(bombard(g, t)).toEqual({ ok: false, reason: MSG.cantBombard });
  expect(bombard(g, 99)).toEqual({ ok: false, reason: MSG.unknownProvince });
  expect(g.armies[0].bombard).toBeUndefined();
  expect(bombard(g, A)).toEqual({ ok: true });
  expect(g.armies[0].bombard).toBe(A);
});

test('an hour of bombarding', () => {
  const lo = Math.floor((2 * 9 * 80) / 100), hi = Math.floor((2 * 9 * 120) / 100);
  const g = seaMap();
  bombard(g, A);
  resolveBombard(g);
  const lost = 100 - hp(g, 1)!;
  expect(lost).toBeGreaterThanOrEqual(lo);
  expect(lost).toBeLessThanOrEqual(hi);
  expect(g.provinces[A].morale).toBe(80 - BOMBARD_MORALE);
  expect(g.provinces[A].owner).toBe(1);
  // a fortress halves it
  const f = seaMap();
  f.provinces[A].buildings = ['fortress'];
  const plain = seaMap();
  bombard(f, A);
  bombard(plain, A);
  resolveBombard(f);
  resolveBombard(plain);
  expect(100 - hp(f, 1)!).toBe(Math.floor((100 - hp(plain, 1)!) / 2));
  // field works do not
  const w = seaMap();
  w.provinces[A].fieldworks = true;
  bombard(w, A);
  resolveBombard(w);
  expect(hp(w, 1)).toBe(hp(plain, 1));
  // not on the hour: nothing
  const n = seaMap();
  n.tick = 1;
  bombard(n, A);
  resolveBombard(n);
  expect(hp(n, 1)).toBe(100);
  expect(n.provinces[A].morale).toBe(80);
});

test('morale never goes below 0 and a weak army is destroyed with an event', () => {
  const g = seaMap();
  g.provinces[A].morale = 1;
  g.armies[1].hp = { ...noUnits(), infantry: 3 };
  bombard(g, A);
  resolveBombard(g);
  expect(g.provinces[A].morale).toBe(0);
  expect(g.armies.map((a) => a.id)).toEqual([0]);
  expect(g.events.some((e) => e.type === 'armyDestroyed' && e.nation === 1 && e.province === A)).toBe(true);
});

test('a building can be hit', () => {
  const hit = (prep: (g: GameState) => void): { g: GameState; seed: number } => {
    for (let seed = 1; seed < 2000; seed++) {
      const g = seaMap();
      g.rng = seed;
      prep(g);
      bombard(g, A);
      const before = JSON.stringify(g.provinces[A]);
      resolveBombard(g);
      const p = g.provinces[A];
      if (JSON.stringify({ ...p, morale: 80 }) !== before.replace(/"morale":\d+/, '"morale":80')) return { g, seed };
    }
    throw new Error('no seed hit a building');
  };
  const { g } = hit((s) => (s.provinces[A].buildings = ['barracks', 'fortress']));
  const p = g.provinces[A];
  expect(p.buildings.length).toBe(1);
  expect(p.construction).toEqual({ building: ['barracks', 'fortress'].find((b) => !p.buildings.includes(b as never)), done: g.tick + Math.floor(BUILDING_STEPS[p.construction!.building] / 2) });
  const w = hit((s) => (s.provinces[A].construction = { building: 'factory', done: s.tick + 10 }));
  expect(w.g.provinces[A].construction).toEqual({ building: 'factory', done: w.g.tick + 10 + BUILDING_STEPS.factory / 2 });
  expect(w.g.provinces[A].buildings).toEqual([]);
});

test('a bombarded building never takes longer than building it new', () => {
  const g = seaMap();
  g.provinces[A].construction = { building: 'factory', done: g.tick + 5 };
  bombard(g, A);
  for (let i = 0; i < 400; i++) {
    g.tick += STEPS_PER_HOUR;
    g.armies[1].hp.infantry = 100000;
    resolveBombard(g);
    const c = g.provinces[A].construction;
    if (c) expect(c.done).toBeLessThanOrEqual(g.tick + BUILDING_STEPS[c.building]);
  }
  expect(g.provinces[A].construction?.done).toBeGreaterThan(0);
});

test('a fleet destroyed earlier in the same hour does not fire', () => {
  const run = (order: boolean) => {
    const g = seaMap();
    // the enemy fleet stands in A and is shelled out of existence by fleet 0 first; its own order would hit our port
    g.armies[1].hp = { ...noUnits(), ship: 1 };
    if (order) g.armies[1].bombard = 0;
    g.armies.push({ id: 2, owner: 0, hp: { ...noUnits(), infantry: 100 }, at: 0, path: [], progressM: 0, inBattle: false });
    g.nextArmyId = 3;
    bombard(g, A);
    resolveBombard(g);
    return g;
  };
  const ghost = run(true), clean = run(false);
  expect(ghost.armies.map((a) => a.id)).toEqual([0, 2]);
  expect(hp(ghost, 2)).toBe(100);
  expect(ghost.provinces[0].morale).toBe(80);
  expect(ghost.rng).toBe(clean.rng);
});

test('bombard ends when it no longer holds', () => {
  const run = (undo: (g: GameState) => void) => {
    const g = seaMap();
    g.provinces[A].buildings = ['barracks'];
    bombard(g, A);
    undo(g);
    const before = JSON.stringify({ p: g.provinces, a: g.armies.filter((a) => a.id === 1), r: g.rng });
    resolveBombard(g);
    expect(g.armies[0].bombard).toBeUndefined();
    expect(JSON.stringify({ p: g.provinces, a: g.armies.filter((a) => a.id === 1), r: g.rng })).toBe(before);
    g.tick += STEPS_PER_HOUR;
    resolveBombard(g);
    expect(JSON.stringify({ p: g.provinces, a: g.armies.filter((a) => a.id === 1), r: g.rng })).toBe(before);
  };
  run((g) => setRelation(g, 0, 1, 'peace'));
  run((g) => { g.armies[0].hp.battleship = 0; });
  run((g) => { g.provinces[A].owner = 2; setRelation(g, 0, 2, 'alliance'); });
  run((g) => { g.provinces[A].terrain = 'plain'; });
  // sailed out of range: the fleet at the far port
  run((g) => { g.armies[0].at = PEACE; g.provinces[PEACE].owner = 0; g.provinces[PEACE].sails = [0]; });
  // empty target: only morale
  const g = seaMap();
  g.armies.splice(1, 1);
  bombard(g, A);
  const rng = g.rng;
  resolveBombard(g);
  expect(g.provinces[A].morale).toBe(80 - BOMBARD_MORALE);
  expect(g.armies[0].bombard).toBe(A);
  expect(g.provinces[A].buildings).toEqual([]);
  expect(g.provinces[A].construction).toBeNull();
  expect(g.rng).not.toBe(rng);
});

test('a fleet at sea bombards from its position and the reach of both ports', () => {
  const g = seaMap();
  g.provinces[0].sails = [A, B];
  g.provinces[B].sails = [0, A];
  expect(applyOrder(g, { type: 'sail', nation: 0, army: 0, to: B })).toEqual({ ok: true });
  expect([...seaReach(g, g.armies[0])].sort()).toEqual([0, A, B].sort());
  expect(bombard(g, B)).toEqual({ ok: false, reason: MSG.cantBombard }); // 400 km away at the start
  for (let i = 0; i < 100; i++) moveArmies(g);
  expect(g.armies[0].progressM).toBeGreaterThan(0);
  expect(bombard(g, B)).toEqual({ ok: true });
  expect(g.armies[0].path).toEqual([B]); // the voyage goes on
  // inland, marching on land: no reach
  const h = seaMap();
  h.armies[0].at = INLAND;
  expect(seaReach(h, h.armies[0]).size).toBe(0);
});

test('ships never take the coast', () => {
  const g = seaMap();
  g.armies[1].hp = { ...noUnits(), infantry: 1000 };
  bombard(g, A);
  g.tick = 0;
  for (let i = 0; i < 48 * STEPS_PER_HOUR; i++) step(g);
  expect(g.provinces[A].owner).toBe(1);
  expect(g.armies[0].bombard).toBe(A);
  expect(g.provinces[A].morale).toBeLessThan(80);
});

test('bombard null cancels', () => {
  const g = seaMap();
  bombard(g, A);
  expect(bombard(g, null)).toEqual({ ok: true });
  expect(g.armies[0].bombard).toBeUndefined();
  resolveBombard(g);
  expect(hp(g, 1)).toBe(100);
});

test('the view shows the order to its owner and allies only', () => {
  const g = seaMap();
  bombard(g, A);
  expect(viewFor(g, 0).armies.find((a) => a.id === 0)?.bombard).toBe(A);
  expect(viewFor(g, 1).armies.find((a) => a.id === 0)?.bombard).toBeUndefined();
});

test('a bombard can be cancelled in battle, but not started', () => {
  const g = seaMap();
  expect(bombard(g, A)).toEqual({ ok: true });
  g.armies[0].inBattle = true;
  expect(bombard(g, A)).toEqual({ ok: false, reason: MSG.armyInBattle });
  expect(bombard(g, null)).toEqual({ ok: true });
  expect(g.armies[0].bombard).toBeUndefined();
  // another nation's army is still not yours to cancel
  expect(applyOrder(g, { type: 'bombard', nation: 1, army: 0, target: null })).toEqual({ ok: false, reason: MSG.armyNotYours });
});
