import { decideOrders } from '../../src/ai/simpleAi';
import { armyActions, sailTargets } from '../../src/game/map/armyActions';
import { dragPlan } from '../../src/game/map/dragMarch';
import { applyOrder, canRecruit, dailyPay, dailyUpdate, noUnits, step, UNIT_PAY, TROOP_TYPES, UNIT_TYPES, viewFor, type GameState } from '../../src/sim';
import { resolveCombat } from '../../src/sim/combat';
import { place, tiny } from './helpers';

const walk = (g: GameState, steps: number) => { for (let i = 0; i < steps; i++) step(g); };
const rich = { food: 1000, wood: 1000, iron: 1000, coal: 1000, oil: 1000 };

describe('pay', () => {
  test('every unit is paid each day out of the taxes, and the view shows what is left', () => {
    const g = tiny();
    g.relations = ['peace'];
    g.armies[0].hp = { ...noUnits(), infantry: 30, tank: 25 };
    expect(dailyPay(g)).toEqual([3 + 8, 5]);
    const v = viewFor(g, 0), before = g.nations[0].stock.money;
    expect(v.pay).toBe(11);
    expect(v.income.money).toBe(16 - 11);
    dailyUpdate(g);
    expect(g.nations[0].stock.money).toBe(before + 5);
    for (const t of TROOP_TYPES) expect(UNIT_PAY[t]).toBeGreaterThan(0);
  });

  test('an empty treasury costs morale like a missing good, but nobody deserts', () => {
    const g = tiny();
    g.relations = ['peace'];
    g.nations[0].stock = { ...rich, money: 0 };
    g.armies[0].hp.infantry = 300;
    dailyUpdate(g);
    expect(g.nations[0].stock.money).toBe(0);
    expect(g.provinces[0].morale).toBe(75);
    expect(g.armies[0].hp.infantry).toBe(300);
    expect(g.events.filter((e) => e.type === 'unpaid')).toMatchObject([{ nation: 0 }]);
    expect(viewFor(g, 1).events.some((e) => e.type === 'unpaid')).toBe(false);
  });

  test('a computer nation stops recruiting before the pay eats its income', () => {
    const g = tiny();
    g.provinces[3].buildings = ['barracks'];
    const recruits = () => decideOrders(viewFor(g, 1)).some((o) => o.type === 'recruit');
    g.armies[1].hp.infantry = 20;
    expect(recruits()).toBe(true);
    g.armies[1].hp.infantry = 90;
    expect(recruits()).toBe(false);
  });
});

describe('stormtroopers', () => {
  test('they need barracks of the third level', () => {
    expect([2, 3].map((l) => canRecruit({ buildings: ['barracks'], levels: { barracks: l } } as never, 'storm'))).toEqual([false, true]);
  });

  test('an attack by them alone gets past half of a fortress, a mixed one past less', () => {
    // what the defender loses in the first round, against the same strength of attack
    const loss = (hp: object, fortress: boolean) => {
      const g = tiny();
      g.armies[1].hp = { ...noUnits(), infantry: 5000 };
      if (fortress) g.provinces[3].buildings = ['fortress'];
      g.armies[0].hp = { ...noUnits(), ...hp };
      place(g, 0, 3);
      g.tick = 0;
      resolveCombat(g);
      return 5000 - g.armies[1].hp.infantry;
    };
    const share = (hp: object) => loss(hp, true) / loss(hp, false);
    expect(share({ mountain: 2500 })).toBeCloseTo(0.6, 1);
    expect(share({ storm: 1200 })).toBeCloseTo(0.8, 1);
    const mixed = share({ storm: 600, mountain: 1250 });
    expect(mixed).toBeGreaterThan(share({ mountain: 2500 }));
    expect(mixed).toBeLessThan(share({ storm: 1200 }));
  });
});

describe('armoured trains', () => {
  const railway = () => {
    const g = tiny();
    g.relations = ['alliance'];
    g.provinces[2].owner = 0;
    g.armies[0].hp = { ...noUnits(), train: 30 };
    for (const p of [0, 1]) g.provinces[p].buildings = ['railway'];
    return g;
  };
  test('one runs between own railway provinces only', () => {
    const g = railway();
    expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 })).toEqual({ ok: true });
    walk(g, 60);
    expect(g.armies[0].at).toBe(1);
    const no = applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 });
    expect(!no.ok && no.reason).toMatch(/railway/);
    g.provinces[2].buildings = ['railway'];
    expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 2 }).ok).toBe(true);
    expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 3 }).ok).toBe(false); // an ally's, railway or not
  });

  test('it stops when the railway ahead is gone, and holds back the whole army until it is split off', () => {
    const g = railway();
    applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 });
    walk(g, 2);
    g.provinces[1].buildings = [];
    walk(g, 2);
    expect(g.armies[0]).toMatchObject({ at: 0, path: [] });
    g.armies[0].hp.infantry = 20;
    expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 }).ok).toBe(false);
    applyOrder(g, { type: 'split', nation: 0, army: 0, units: { train: 1 } });
    expect(applyOrder(g, { type: 'move', nation: 0, army: 0, to: 1 }).ok).toBe(true);
  });

  test('dragging it off the railway says why it cannot go, and it never sails', () => {
    const g = railway(), v = viewFor(g, 0), a = v.armies.find((x) => x.id === 0)!;
    expect(dragPlan(v, a, [30, 0], 0.2, 1, false).order).toMatchObject({ to: 1 });
    expect(dragPlan(v, a, [60, 0], 0.2, 2, false)).toMatchObject({ order: null, label: expect.stringMatching(/railway/) });
    g.armies[0].hp.ship = 10;
    g.provinces[0].terrain = 'coast';
    g.provinces[0].sails = [2];
    const w = viewFor(g, 0);
    expect(sailTargets(w, w.armies[0])).toEqual([]);
    expect(armyActions(w, w.armies[0])).not.toContain('sail');
    expect(applyOrder(g, { type: 'sail', nation: 0, army: 0, to: 2 }).ok).toBe(false);
  });
});
