import { noUnits } from '../../src/sim';
import { SHIP_SEA_PERCENT, SPEED_M_PER_STEP } from '../../src/sim/balance';
import { armyStrength, resolveCombat, type Battle } from '../../src/sim/combat';
import { MSG } from '../../src/sim/messages';
import { moveArmies } from '../../src/sim/movement';
import { applyOrder } from '../../src/sim/orders';
import { setRelation } from '../../src/sim/relations';
import { armyPosition, atSea, canCarry, sailKm } from '../../src/sim/sea';
import { viewFor } from '../../src/sim/view';
import type { Army, GameState, Province } from '../../src/sim/types';
import { tiny } from './helpers';

const SHIP = SPEED_M_PER_STEP.ship;

/** Five coast provinces 0–4 at x = 0, 300, 600, 900 and 2000 km. Land link 0–1 only. Fleets from 0, 2 and 3 can reach each other. */
function seaMap(): GameState {
  const g = tiny();
  const xs = [0, 300, 600, 900, 2000];
  const sails: Record<number, number[]> = { 0: [2, 3], 2: [0, 3], 3: [0, 2] };
  g.provinces = xs.map((x, id): Province => ({
    id,
    name: `S${id}`,
    center: [x, 0],
    polygon: [[x - 15, -15], [x + 15, -15], [x + 15, 15], [x - 15, 15]],
    neighbors: id === 0 ? [{ to: 1, km: 300 }] : id === 1 ? [{ to: 0, km: 300 }] : [],
    terrain: 'coast',
    owner: id < 2 ? 0 : 1,
    morale: 80,
    resource: 'food',
    buildings: [],
    construction: null,
    recruiting: null,
    ...(sails[id] ? { sails: sails[id] } : {}),
  }));
  g.width = 2100;
  g.armies = [
    { id: 0, owner: 0, hp: { ...noUnits(), infantry: 100, ship: 10 }, at: 0, path: [], progressM: 0, inBattle: false },
    { id: 1, owner: 1, hp: { ...noUnits(), infantry: 100, ship: 10 }, at: 3, path: [], progressM: 0, inBattle: false },
  ];
  return g;
}
function addLand(g: GameState, a: number, b: number, km: number, extra: { sea?: true } = {}): void {
  g.provinces[a].neighbors.push({ to: b, km, ...extra });
  g.provinces[b].neighbors.push({ to: a, km, ...extra });
}
const dist = (g: GameState, a: Army, b: Army) => {
  const [p, q] = [armyPosition(g, a), armyPosition(g, b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
};
function stepsToArrive(g: GameState, army: Army): number {
  let n = 0;
  while (army.path.length && n < 100000) {
    moveArmies(g);
    n++;
  }
  return n;
}

test('sailKm is the straight distance between two centres, at least 1', () => {
  expect(sailKm([0, 0], [300, 400])).toBe(500);
  expect(sailKm([5, 5], [5, 5])).toBe(1);
});

test('sails to a coast on the same sea', () => {
  const g = seaMap();
  expect(applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 3 })).toEqual({ ok: true });
  const a = g.armies[0];
  expect(a).toMatchObject({ path: [3], routes: ['sail'], progressM: 0 });
  expect(atSea(g, a)).toBe(true);
  expect(stepsToArrive(g, a)).toBe(Math.ceil(900000 / SHIP));
  expect(a.at).toBe(3);
  expect(atSea(g, a)).toBe(false);
  expect(a.surprise).toBeUndefined();
  expect(a.riverRounds).toBeUndefined();
});

test('sailing refusals', () => {
  const sail = (g: GameState, to: number) => applyOrder(g, { type: 'sail', nation: 0, army: 0, to });
  const g = seaMap();
  g.armies[0].hp = { ...noUnits(), infantry: 100 };
  expect(sail(g, 3)).toEqual({ ok: false, reason: MSG.noShips });
  g.armies[0].hp = { ...noUnits(), infantry: 110, ship: 10 };
  expect(sail(g, 3)).toEqual({ ok: false, reason: MSG.notEnoughShips });
  g.armies[0].hp = { ...noUnits(), infantry: 100, ship: 10 };
  expect(canCarry(g.armies[0])).toBe(true);
  expect(sail(g, 1)).toEqual({ ok: false, reason: MSG.cantSailThere });
  expect(sail(g, 4)).toEqual({ ok: false, reason: MSG.cantSailThere });
  g.provinces[0].terrain = 'plain';
  expect(sail(g, 3)).toEqual({ ok: false, reason: MSG.notInPort });
  g.provinces[0].terrain = 'coast';
  expect(g.armies[0].path).toEqual([]);
  expect(sail(g, 3)).toEqual({ ok: true });
  expect(sail(g, 2)).toEqual({ ok: false, reason: MSG.armyMustStand });
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 0, route: 'sail' as never })).toEqual({ ok: false, reason: MSG.invalidOrder });
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 0, route: 'road' })).toEqual({ ok: false, reason: MSG.invalidOrder });
  expect(applyOrder(g, { type: 'route', nation: 0, army: 0, step: 0, route: 'track' })).toEqual({ ok: false, reason: MSG.invalidOrder });
  // peace closes their land: no access
  const h = seaMap();
  setRelation(h, 0, 1, 'peace');
  expect(applyOrder(h, { type: 'sail', nation: 0, army: 0, to: 3 })).toEqual({ ok: false, reason: MSG.noAccess });
  expect(h.armies[0].path).toEqual([]);
});

test('a ships-only army can sail but never march', () => {
  const g = seaMap();
  g.armies[0].hp = { ...noUnits(), ship: 30 };
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 })).toEqual({ ok: false, reason: MSG.shipsCannotMarch });
  expect(applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 2 })).toEqual({ ok: true });
  // off the enemy port it turns, and comes home
  expect(stepsToArrive(g, g.armies[0])).toBe(2 * Math.ceil(600000 / SHIP));
  expect(g.armies[0].at).toBe(0);
});

test('a ships-only army left on a march stops cleanly where it left', () => {
  const g = seaMap();
  addLand(g, 0, 3, 900, { sea: true });
  const a = g.armies[0];
  a.hp = { ...noUnits(), ship: 30 };
  a.path = [3];
  a.progressM = 1000;
  moveArmies(g);
  expect(a).toMatchObject({ at: 0, path: [], progressM: 0 });
  expect(a.routes ?? []).toEqual([]);
});

test('a voyage to a land that closes ends in the home port', () => {
  const g = seaMap();
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 2 });
  const a = g.armies[0];
  for (let i = 0; i < 200; i++) moveArmies(g);
  expect(a.progressM).toBeGreaterThan(0);
  setRelation(g, 0, 1, 'peace');
  moveArmies(g);
  expect(a).toMatchObject({ at: 0, path: [], progressM: 0 });
  expect(a.routes ?? []).toEqual([]);
});

test('a move from a sailing army keeps the sail step', () => {
  const g = seaMap();
  addLand(g, 2, 3, 300);
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 2 });
  expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 })).toEqual({ ok: true });
  expect(g.armies[0].path).toEqual([2, 3]);
  expect(g.armies[0].routes).toEqual(['sail', 'road']);
});

test('fleets at war fight within 150 km', () => {
  const g = seaMap();
  g.armies = [g.armies[0], { ...g.armies[1], at: 3 }];
  const [a, b] = g.armies;
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 3 });
  applyOrder(g, { type: 'sail', nation: 1, army: 1, to: 0 });
  let first = -1;
  let before = Infinity;
  for (let n = 1; n < 1000 && first < 0; n++) {
    moveArmies(g);
    resolveCombat(g);
    if (a.inBattle) first = n;
    else before = dist(g, a, b);
  }
  expect(first).toBeGreaterThan(200);
  expect(before).toBeGreaterThan(150);
  expect(dist(g, a, b)).toBeLessThanOrEqual(150);
  expect(b.inBattle).toBe(true);
  expect(g.events.some((e) => e.type === 'battle')).toBe(true);
});

test('a fleet 200 km from the other does not fight', () => {
  const g = seaMap();
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 3 });
  applyOrder(g, { type: 'sail', nation: 1, army: 1, to: 0 });
  g.armies[0].progressM = 350000;
  g.armies[1].progressM = 350000;
  expect(dist(g, g.armies[0], g.armies[1])).toBe(200);
  resolveCombat(g);
  expect(g.armies.map((a) => a.inBattle)).toEqual([false, false]);
});

test('fleets of nations at peace do not fight', () => {
  const g = seaMap();
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 3 });
  applyOrder(g, { type: 'sail', nation: 1, army: 1, to: 0 });
  g.armies[0].progressM = 450000;
  g.armies[1].progressM = 450000;
  setRelation(g, 0, 1, 'passage');
  resolveCombat(g);
  expect(g.armies.map((a) => a.inBattle)).toEqual([false, false]);
});

test('troops hardly fight at sea, warships do', () => {
  const g = seaMap();
  addLand(g, 0, 3, 900, { sea: true });
  const [a, b] = g.armies;
  a.hp = { ...noUnits(), infantry: 100, ship: 10 };
  b.hp = { ...noUnits(), infantry: 200 };
  const battle: Battle = { province: 0, inProvince: false, atSea: true, armies: [a, b] };
  expect(armyStrength(g, battle, a, false)).toBe(Math.floor((20 * SHIP_SEA_PERCENT) / 100));
  expect(armyStrength(g, battle, a, false)).toBe(2);
  expect(armyStrength(g, battle, b, true)).toBe(10); // no home advantage at sea
  // no terrain, river or mountain effects at sea
  a.hp = { ...noUnits(), mountain: 100, ship: 10 };
  g.provinces[0].terrain = 'forest';
  a.riverRounds = 3;
  expect(armyStrength(g, battle, a, false)).toBe(2);
  // the same two armies, met on a sea crossing, fight at sea: a warship decides it
  a.hp = { ...noUnits(), infantry: 100, ship: 10, battleship: 40 };
  delete a.riverRounds;
  a.path = [3];
  a.routes = undefined;
  a.at = 0;
  b.at = 3;
  b.path = [0];
  a.progressM = 450000;
  b.progressM = 450000;
  expect(atSea(g, a)).toBe(true);
  const hit = (x: Army) => x.hp.infantry + x.hp.ship + x.hp.battleship;
  const start = [hit(a), hit(b)];
  for (let t = 0; t < 6 * 5; t++) {
    g.tick = t;
    resolveCombat(g);
  }
  expect(a.inBattle && b.inBattle).toBe(true);
  expect(start[1] - hit(b)).toBeGreaterThan(start[0] - hit(a));
});

test('an army of ships alone survives at sea and an army without ships fights at a quarter', () => {
  const g = seaMap();
  addLand(g, 0, 3, 900, { sea: true });
  const [a, b] = g.armies;
  a.hp = { ...noUnits(), ship: 500 };
  b.hp = { ...noUnits(), infantry: 100, ship: 10 };
  a.at = 0;
  a.path = [3];
  b.at = 3;
  b.path = [0];
  a.progressM = 450000;
  b.progressM = 450000;
  g.tick = 0;
  resolveCombat(g);
  expect(g.armies).toContain(a);
  expect(a.hp.ship).toBeLessThan(500);
  expect(a.hp.ship).toBeGreaterThan(0);
  // ships are hit before the troops they carry
  expect(b.hp.ship).toBeLessThan(10);
  expect(b.hp.infantry).toBe(100);
});

test('ships are hit before the troops at sea; an army with no hit points left sinks', () => {
  const g = seaMap();
  addLand(g, 0, 3, 900, { sea: true });
  const [a, b] = g.armies;
  a.hp = { ...noUnits(), infantry: 10, ship: 10 };
  b.hp = { ...noUnits(), infantry: 1000, ship: 100 };
  a.at = 0; a.path = [3]; a.progressM = 450000;
  b.at = 3; b.path = [0]; b.progressM = 450000;
  for (let t = 0; t < 600 && g.armies.includes(a); t += 6) {
    g.tick = t;
    resolveCombat(g);
    if (g.armies.includes(a) && a.hp.ship > 0) expect(a.hp.infantry).toBe(10);
  }
  expect(g.armies).not.toContain(a);
  expect(g.events.some((e) => e.type === 'armyDestroyed' && e.nation === 0)).toBe(true);
});

test('who sees a sailing army', () => {
  const g = seaMap();
  // nation 1 keeps only province 2 (x = 600); nation 0 owns the rest
  for (const p of g.provinces) p.owner = p.id === 2 ? 1 : 0;
  g.armies = [g.armies[0]];
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 3 });
  const a = g.armies[0];
  const seenBy = (n: number) => viewFor(g, n).armies.some((x) => x.id === 0);
  a.progressM = 100000; // x = 100, 500 km from province 2
  expect(seenBy(1)).toBe(false);
  expect(seenBy(0)).toBe(true);
  a.progressM = 400000; // x = 400, 200 km from province 2
  expect(seenBy(1)).toBe(true);
  expect(viewFor(g, 1).armies.find((x) => x.id === 0)!.atSea).toBe(true);
  a.progressM = 650000; // x = 650
  expect(seenBy(1)).toBe(true);
  a.progressM = 899000; // x = 899, 299 km from province 2
  expect(seenBy(1)).toBe(true);
  // not a coast: no sight from it
  g.provinces[2].terrain = 'plain';
  expect(seenBy(1)).toBe(false);
  g.provinces[2].terrain = 'coast';
  // the port it sails to, or the port it left, seen: seen
  a.progressM = 100000;
  g.provinces[3].owner = 1;
  expect(seenBy(1)).toBe(true);
  g.provinces[3].owner = 0;
  expect(seenBy(1)).toBe(false);
  g.provinces[1].owner = 1; // its land link to port 0: nation 1 sees port 0
  expect(seenBy(1)).toBe(true);
});

test('an ally always sees a sailing army; an ordinary sea crossing keeps the old rule', () => {
  const g = seaMap();
  g.nations.push({ ...g.nations[1], id: 2, name: 'Två', capital: 4 });
  g.relations = ['war', 'alliance', 'war'];
  g.peaceMade = [-1, -1, -1];
  g.opinion = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of g.provinces) p.owner = p.id === 2 ? 1 : p.id === 4 ? 2 : 0;
  g.armies = [g.armies[0]];
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 3 });
  g.armies[0].progressM = 100000;
  expect(viewFor(g, 2).armies.some((x) => x.id === 0)).toBe(true);
  expect(viewFor(g, 1).armies.some((x) => x.id === 0)).toBe(false);
  // on a sea crossing the old rule applies: only the land it stands in or heads for
  addLand(g, 0, 3, 900, { sea: true });
  g.armies[0].path = [3];
  g.armies[0].routes = ['road'];
  g.armies[0].progressM = 400000;
  expect(atSea(g, g.armies[0])).toBe(true);
  expect(viewFor(g, 1).armies.some((x) => x.id === 0)).toBe(false);
});

test('turning back at sea', () => {
  const g = seaMap();
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 2 });
  const a = g.armies[0];
  a.progressM = 300000;
  expect(applyOrder(g, { type: 'turnBack', nation: 0, army: 0 })).toEqual({ ok: true });
  expect(a).toMatchObject({ at: 2, path: [0], routes: ['sail'], progressM: 300000 });
  expect(stepsToArrive(g, a)).toBe(Math.ceil(300000 / SHIP));
  expect(a.at).toBe(0);
});

test('armyPosition runs along the line between the centres', () => {
  const g = seaMap();
  const a = g.armies[0];
  expect(armyPosition(g, a)).toEqual([0, 0]);
  applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 2 });
  a.progressM = 300000;
  expect(armyPosition(g, a)).toEqual([300, 0]);
  a.progressM = 600000;
  expect(armyPosition(g, a)).toEqual([600, 0]);
});

test('a view does not share the sailing list with the state', () => {
  const g = seaMap();
  const v = viewFor(g, 0);
  expect(v.provinces[0].sails).toEqual([2, 3]);
  expect(v.provinces[0].sails).not.toBe(g.provinces[0].sails);
  expect(v.provinces[1].sails).toBeUndefined();
});
