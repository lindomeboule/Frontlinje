import { applyOrder, canRecruit, dailyNeeds, dailyPay, noUnits, SPEED_M_PER_STEP, step, UNIT_COST, UNIT_HP, unitKeep, viewFor, type Army, type GameState, type Province, type UnitType } from '../../src/sim';
import { armyStrength, resolveCombat, type Battle } from '../../src/sim/combat';
import { finishWork } from '../../src/sim/economy';
import { MSG } from '../../src/sim/messages';
import { moveArmies } from '../../src/sim/movement';
import { decideOrders } from '../../src/ai/simpleAi';
import { deserialize, serialize } from '../../src/app/save';
import { boatOf, hoursLeft } from '../../src/game/map/marks';
import { marchOrders } from '../../src/game/map/routeOrders';
import { mayChooseTarget } from '../../src/game/mobile/shell';
import { tiny } from './helpers';

const units = (n: Partial<Record<UnitType, number>>) => {
  const hp = noUnits();
  for (const [t, c] of Object.entries(n)) hp[t as UnitType] = c! * UNIT_HP[t as UnitType];
  return hp;
};
const army = (id: number, owner: number, at: number, n: Partial<Record<UnitType, number>>): Army => ({ id, owner, hp: units(n), at, path: [], progressM: 0, inBattle: false });

/** Coasts at x = 0 and 200 (ours), 600 and 900 km (theirs), all on one sea; no roads. */
function sea(...armies: Army[]): GameState {
  const g = tiny();
  g.provinces = [0, 200, 600, 900].map((x, id): Province => ({
    id, name: `S${id}`, center: [x, 0], polygon: [[x - 15, -15], [x + 15, -15], [x + 15, 15], [x - 15, 15]], neighbors: [], terrain: 'coast',
    owner: id < 2 ? 0 : 1, morale: 80, resource: 'food', buildings: [], construction: null, recruiting: null, sails: [0, 1, 2, 3].filter((s) => s !== id),
  }));
  g.width = 1000;
  g.armies = armies;
  g.nextArmyId = 50;
  g.tick = 1;
  return g;
}
const sail = (g: GameState, id: number, to: number, km = 0) => {
  const a = g.armies.find((x) => x.id === id)!;
  expect(applyOrder(g, { type: 'sail', nation: a.owner, army: id, to })).toEqual({ ok: true });
  a.progressM = km * 1000;
  return a;
};
const patrol = (g: GameState, id: number, on = true) => applyOrder(g, { type: 'patrol', nation: g.armies.find((a) => a.id === id)!.owner, army: id, on });
const seen = (g: GameState, by: number, id: number) => viewFor(g, by).armies.some((a) => a.id === id);
/** fights the two out at close quarters; the numbers of units left */
function duel(a: Partial<Record<UnitType, number>>, b: Partial<Record<UnitType, number>>, seed = 1): number[] {
  const g = sea(army(0, 0, 0, a), army(1, 1, 3, b));
  g.rng = seed;
  sail(g, 0, 3, 450);
  sail(g, 1, 0, 450);
  for (let h = 0; h < 200 && g.armies.length === 2; h++) {
    g.tick = h * 6;
    resolveCombat(g);
  }
  return [0, 1].map((id) => (g.armies.some((x) => x.id === id) ? 1 : 0));
}

describe('warships', () => {
  test('cost, harbour level and keep are those of the table', () => {
    const p = sea().provinces[0];
    p.buildings = ['harbour'];
    expect(canRecruit(p, 'ship')).toBe(true);
    for (const [unit, level] of [['destroyer', 2], ['submarine', 3], ['battleship', 4]] as const) {
      p.levels = { harbour: level };
      expect(canRecruit(p, unit)).toBe(true);
      p.levels = level === 2 ? {} : { harbour: level - 1 };
      expect(canRecruit(p, unit)).toBe(false);
    }
    expect(UNIT_COST.battleship).toEqual({ iron: 900, coal: 500, money: 3500 });
    expect(unitKeep('destroyer')).toEqual({ food: 10, coal: 10, money: 50 });
    expect(unitKeep('submarine')).toEqual({ food: 10, oil: 10, money: 60 });
    expect(unitKeep('battleship')).toEqual({ food: 20, coal: 30, money: 150 });
    const g = sea(army(0, 0, 0, { battleship: 2 }));
    expect(dailyNeeds(g)[0]).toMatchObject({ food: 40, coal: 60 });
    expect(dailyPay(g)[0]).toBe(300);
  });

  test('each beats what it should', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(duel({ destroyer: 1 }, { submarine: 1 }, seed)).toEqual([1, 0]);
      expect(duel({ submarine: 3 }, { battleship: 1 }, seed)).toEqual([1, 0]);
      expect(duel({ battleship: 1 }, { destroyer: 3 }, seed)).toEqual([1, 0]);
      expect(duel({ submarine: 1 }, { ship: 1, infantry: 10 }, seed)).toEqual([1, 0]);
    }
  });

  test('a destroyer finds two submarines; the rest strike from hiding', () => {
    const g = sea(army(0, 0, 0, { submarine: 3 }), army(1, 1, 3, { destroyer: 1 }));
    const battle: Battle = { province: 0, inProvince: false, atSea: true, armies: g.armies };
    expect(armyStrength(g, battle, g.armies[0], false)).toBe(7 + 1 + 1);
    expect(armyStrength(g, battle, g.armies[1], false)).toBe(6); // strong against submarines
  });

  test('troops go down with their transports, and the escort is hit first', () => {
    const g = sea(army(0, 0, 0, { infantry: 20, ship: 2, destroyer: 1 }), army(1, 1, 3, { battleship: 1 }));
    const a = sail(g, 0, 3, 450);
    sail(g, 1, 0, 450);
    g.tick = 0;
    resolveCombat(g);
    expect(a.hp.destroyer).toBeLessThan(UNIT_HP.destroyer);
    expect(a.hp.ship).toBe(20);
    for (let h = 1; h < 50 && a.hp.ship > 10; h++) {
      g.tick = h * 6;
      resolveCombat(g);
    }
    expect(a.hp.ship).toBeGreaterThan(0);
    expect(a.hp.infantry).toBe(100);
  });

  test('a fleet sails at the pace of its slowest ship, on the map too', () => {
    const g = sea(army(0, 0, 0, { destroyer: 2 }), army(2, 0, 1, { destroyer: 1, battleship: 1 }));
    const [a, b] = [sail(g, 0, 1), sail(g, 2, 0)];
    const view = viewFor(g, 0);
    const [fast, slow] = view.armies.map((x) => hoursLeft(view, x)!);
    expect(slow).toBeGreaterThan(fast * 1.8);
    moveArmies(g);
    expect(a.progressM).toBe(SPEED_M_PER_STEP.destroyer);
    expect(b.progressM).toBe(SPEED_M_PER_STEP.battleship);
  });

  test('ships without troops turn for home at an enemy port', () => {
    const g = sea(army(0, 0, 0, { destroyer: 1 }), army(1, 1, 2, { infantry: 5 }));
    const a = sail(g, 0, 2, 599);
    step(g);
    expect(a).toMatchObject({ at: 2, path: [0], routes: ['sail'] });
    for (let i = 0; i < 400 && a.path.length; i++) step(g);
    expect(a).toMatchObject({ at: 0, path: [] });
    expect(g.armies).toHaveLength(2);
  });

  test('two fleets in one port fight as at sea, not as armies', () => {
    const g = sea(army(0, 0, 0, { battleship: 1 }), army(1, 1, 0, { destroyer: 1 }));
    g.tick = 0;
    resolveCombat(g);
    expect(g.armies.map((a) => a.id)).toContain(0);
  });
});

describe('patrol', () => {
  test('only warships without troops, in port', () => {
    const g = sea(army(0, 0, 0, { destroyer: 1, infantry: 1 }), army(2, 0, 1, { ship: 2 }), army(3, 0, 1, { destroyer: 1 }));
    expect(patrol(g, 0)).toEqual({ ok: false, reason: MSG.cantPatrol });
    expect(patrol(g, 2)).toEqual({ ok: false, reason: MSG.cantPatrol });
    expect(patrol(g, 3)).toEqual({ ok: true });
    expect(viewFor(g, 0).armies.find((a) => a.id === 3)!.patrol).toBe(true);
    expect(deserialize(serialize(g)).armies.find((a) => a.id === 3)!.patrol).toBe(true);
    // an enemy is not told
    g.provinces[1].neighbors = [{ to: 2, km: 400 }];
    g.provinces[2].neighbors = [{ to: 1, km: 400 }];
    const theirs = viewFor(g, 1).armies.find((a) => a.id === 3)!;
    expect(theirs).toBeDefined();
    expect(theirs.patrol).toBeUndefined();
    expect(patrol(g, 3, false)).toEqual({ ok: true });
    expect(g.armies[2].patrol).toBeUndefined();
  });

  test('meets a fleet within 300 km; one at rest does not', () => {
    const run = (on: boolean) => {
      const g = sea(army(0, 0, 0, { destroyer: 1 }), army(1, 1, 3, { ship: 1, infantry: 5 }));
      if (on) patrol(g, 0);
      sail(g, 1, 1, 610); // 290 km from port 0
      resolveCombat(g);
      return g.armies.map((a) => a.inBattle);
    };
    expect(run(true)).toEqual([true, true]);
    expect(run(false)).toEqual([false, false]);
  });

  test('submarines slip past a patrol without destroyers', () => {
    const run = (guard: UnitType) => {
      const g = sea(army(0, 0, 0, { [guard]: 1 }), army(1, 1, 3, { submarine: 1 }));
      patrol(g, 0);
      sail(g, 1, 1, 640); // 260 km from port 0
      resolveCombat(g);
      return g.armies[0].inBattle;
    };
    expect(run('battleship')).toBe(false);
    expect(run('destroyer')).toBe(true);
  });

  test('ends when it sails or troops join it, and recruits do not go aboard', () => {
    const g = sea(army(0, 0, 0, { destroyer: 2 }), army(2, 0, 0, { infantry: 1 }));
    patrol(g, 0);
    expect(applyOrder(g, { type: 'split', nation: 0, army: 0, units: { destroyer: 1 } })).toEqual({ ok: true });
    expect(g.armies.filter((a) => a.patrol)).toHaveLength(2);
    g.provinces[0].recruiting = { unit: 'infantry', done: g.tick };
    finishWork(g);
    expect(g.armies[0].hp.infantry).toBe(0);
    expect(g.armies[1].hp.infantry).toBe(20);
    g.provinces[0].recruiting = { unit: 'submarine', done: g.tick };
    finishWork(g);
    expect(g.armies[0].hp.submarine).toBe(10);
    expect(applyOrder(g, { type: 'merge', nation: 0, army: 2, into: 0 })).toEqual({ ok: true });
    expect(g.armies[0].patrol).toBeUndefined();
    const fresh = g.armies.find((a) => a.patrol)!;
    sail(g, fresh.id, 1);
    expect(fresh.patrol).toBeUndefined();
  });

  test('an enemy army marching into the port is still fought on land', () => {
    const g = sea(army(0, 0, 0, { destroyer: 1 }), army(1, 1, 0, { infantry: 5 }), army(2, 1, 3, { ship: 1 }));
    patrol(g, 0);
    sail(g, 2, 1, 650);
    g.tick = 0;
    resolveCombat(g);
    expect(g.armies.map((a) => a.id)).toEqual([1, 2]);
  });
});

describe('submarines are hidden', () => {
  test('until they are close to a fleet, or a destroyer is near', () => {
    const g = sea(army(0, 0, 0, { battleship: 1 }), army(1, 1, 3, { submarine: 1 }));
    patrol(g, 0);
    const sub = sail(g, 1, 0, 650); // 250 km off, right by our coast at 200
    expect(seen(g, 0, 1)).toBe(false);
    expect(seen(g, 1, 1)).toBe(true);
    g.armies[0].hp = units({ destroyer: 1 });
    expect(seen(g, 0, 1)).toBe(true);
    g.armies[0].hp = units({ battleship: 1 });
    sub.progressM = 810000;
    expect(seen(g, 0, 1)).toBe(true); // 90 km
    sub.progressM = 650000;
    sub.hp.destroyer = 14; // a ship on the surface gives them away
    expect(seen(g, 0, 1)).toBe(true);
  });
});

describe('the computer', () => {
  test('buys a warship when it has troops enough, and puts it on patrol', () => {
    const g = sea(army(0, 1, 3, { infantry: 20 }), army(1, 1, 3, { destroyer: 1 }), army(2, 0, 0, { infantry: 3 }));
    g.nations[1].capital = 3;
    Object.assign(g.provinces[3], { buildings: ['harbour'], levels: { harbour: 4 } });
    g.nations[1].stock = { food: 90000, wood: 90000, iron: 90000, coal: 90000, oil: 90000, money: 90000 };
    for (const p of g.provinces) if (p.owner === 1) p.rich = 200;
    const orders = decideOrders(viewFor(g, 1));
    expect(orders).toContainEqual({ type: 'patrol', nation: 1, army: 1, on: true });
    for (const o of orders) if ('army' in o) expect(applyOrder(structuredClone(g), o)).toEqual({ ok: true });
    expect(orders.some((o) => o.type === 'merge')).toBe(false);
  });

  test('a battleship shells the coast across the water', () => {
    const g = sea(army(0, 1, 2, { battleship: 1 }), army(2, 0, 1, { infantry: 3 }));
    g.provinces[2].center = [450, 0];
    // never at a player's coast
    expect(decideOrders(viewFor(g, 1)).some((o) => o.type === 'bombard')).toBe(false);
    g.nations[0].isHuman = false;
    expect(decideOrders(viewFor(g, 1))).toContainEqual({ type: 'bombard', nation: 1, army: 0, target: 1 });
  });
});

test('a click on a coast sends a fleet there; a fleet is not dragged along roads', () => {
  const g = sea(army(0, 0, 0, { destroyer: 1 }), army(2, 0, 1, { infantry: 1, ship: 1 }));
  const v = viewFor(g, 0), [fleet, troops] = v.armies;
  expect(marchOrders(0, fleet, 1, true)).toEqual([{ type: 'sail', nation: 0, army: 0, to: 1 }]);
  expect(marchOrders(0, troops, 0, false)).toEqual([{ type: 'move', nation: 0, army: 2, to: 0 }]);
  expect(mayChooseTarget(v, fleet, true)).toBe(false);
  expect(mayChooseTarget(v, troops, true)).toBe(true);
  expect(boatOf('destroyer')).toBe('destroyer');
  expect(boatOf('infantry')).toBe('ship');
});
