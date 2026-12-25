import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { decideOrders } from '../../src/ai/simpleAi';
import { deserialize, serialize } from '../../src/app/save';
import { airBasesFor } from '../../src/game/countryInfo';
import { flightMarks } from '../../src/game/map/marks';
import { describeEvent } from '../../src/game/text';
import { PlanesHere, SendPlanes } from '../../src/game/ui/AirPanel';
import { UnitCard } from '../../src/game/ui/UnitCards';
import {
  airfieldRoom, applyOrder, canRecruit, dailyNeeds, dailyPay, noUnits, planeCount, PLANES, planeSteps, planesIn, SCORE_RULES, step, unitKeep, viewFor, type GameState, type Order, type PlaneHp, type PlaneType,
} from '../../src/sim';
import { finishWork } from '../../src/sim/economy';
import { MSG } from '../../src/sim/messages';
import { tiny } from './helpers';

const full = (n: Partial<Record<PlaneType, number>>): PlaneHp => Object.fromEntries(Object.entries(n).map(([t, c]) => [t, c! * PLANES[t as PlaneType].hp]));

/** 0 and 1 ours, 2 and 3 theirs, 150 km apart; an airfield of level 4 at each capital (0 and 3) */
function game(ours: Partial<Record<PlaneType, number>> = {}, theirs: Partial<Record<PlaneType, number>> = {}): GameState {
  const g = tiny();
  g.armies = [];
  g.provinces.forEach((p, i) => (p.center = [i * 150, 0]));
  for (const i of [0, 3]) {
    g.provinces[i].buildings = ['airfield'];
    g.provinces[i].levels = { airfield: 4 };
  }
  if (Object.keys(ours).length) g.provinces[0].planes = full(ours);
  if (Object.keys(theirs).length) g.provinces[3].planes = full(theirs);
  g.tick = 1;
  return g;
}
const fly = (target: number, planes: Partial<Record<PlaneType, number>>, province = 0, nation = 0): Order => ({ type: 'fly', nation, province, target, planes });
const reason = (g: GameState, o: Order) => { const r = applyOrder(g, o); return r.ok ? '' : r.reason; };
/** until every plane is on the ground again */
const land = (g: GameState) => { for (let i = 0; i < 400 && g.flights; i++) step(g); expect(g.flights).toBeUndefined(); };
const air = (g: GameState) => g.events.filter((e) => e.type === 'air');

describe('the airfield', () => {
  test('each level opens a plane and gives room for more', () => {
    const p = game().provinces[0];
    for (const [unit, level] of [['scout', 1], ['fighter', 2], ['bomber', 3]] as const)
      for (const l of [1, 2, 3, 4]) {
        p.levels = l > 1 ? { airfield: l } : undefined;
        expect([unit, l, canRecruit(p, unit)]).toEqual([unit, l, l >= level]);
        expect(airfieldRoom(p)).toBe(4 * l);
      }
  });

  test('planes are built, kept and paid, wherever they are', () => {
    const g = game();
    expect(applyOrder(g, { type: 'recruit', nation: 0, province: 0, unit: 'bomber' })).toEqual({ ok: true });
    g.tick = g.provinces[0].recruiting!.done;
    finishWork(g);
    expect(g.provinces[0].planes).toEqual({ bomber: 12 });
    expect(g.armies).toEqual([]);
    expect([dailyNeeds(g)[0].oil, dailyNeeds(g)[0].food, dailyPay(g)[0]]).toEqual([20, 0, 70]);
    expect(unitKeep('bomber')).toEqual({ oil: 20, money: 70 });
    applyOrder(g, fly(2, { bomber: 1 }));
    expect([dailyNeeds(g)[0].oil, dailyPay(g)[0]]).toEqual([20, 70]);
  });

  test('a full airfield takes no more, planes in the air counted', () => {
    const g = game({ scout: 4 });
    g.provinces[0].levels = undefined;
    applyOrder(g, fly(2, { scout: 2 }));
    expect(reason(g, { type: 'recruit', nation: 0, province: 0, unit: 'scout' })).toBe(MSG.airfieldFull(4));
  });

  test('hurt planes are mended at the end of the day', () => {
    const g = game();
    g.provinces[0].planes = { bomber: 13 };
    g.tick = 143;
    step(g);
    expect(g.provinces[0].planes).toEqual({ bomber: 24 });
  });

  test('taken by an enemy: the planes on the ground are lost, those in the air find another airfield or none', () => {
    const g = game({ scout: 2 });
    g.rules = SCORE_RULES;
    applyOrder(g, fly(2, { scout: 1 }));
    g.armies = [{ id: 0, owner: 1, hp: { ...noUnits(), infantry: 50 }, at: 0, path: [], progressM: 0, inBattle: false }];
    land(g);
    expect(g.provinces.every((p) => p.owner === 1 || !p.planes)).toBe(true);
    expect(g.provinces[0].planes).toBeUndefined();
    const other = game({ scout: 1 });
    other.provinces[1].buildings = ['airfield'];
    applyOrder(other, fly(2, { scout: 1 }));
    other.provinces[0].buildings = [];
    land(other);
    expect(other.provinces[1].planes).toEqual({ scout: 6 });
  });
});

describe('orders', () => {
  test('refusals', () => {
    const g = game({ scout: 1, fighter: 2, bomber: 1 });
    expect(reason(g, fly(2, { bomber: 2 }))).toBe(MSG.noPlanes);
    expect(reason(g, fly(2, {}))).toBe(MSG.invalidOrder);
    expect(reason(g, fly(2, { bomber: -1, scout: 1 }))).toBe(MSG.invalidOrder);
    expect(reason(g, fly(2, { tank: 1 } as never))).toBe(MSG.invalidOrder);
    expect(reason(g, fly(0, { scout: 1 }))).toBe(MSG.invalidOrder);
    expect(reason(g, fly(1, { scout: 1 }))).toBe(MSG.noAirfield); // an own province without one
    expect(reason(g, fly(3, { bomber: 1, fighter: 1 }))).toBe(MSG.planesTooFar(400)); // 450 km: the fighters cannot follow
    expect(reason(g, fly(2, { scout: 1 }, 3))).toBe(MSG.notYourProvince);
    g.relations = ['peace'];
    expect(reason(g, fly(2, { bomber: 1 }))).toBe(MSG.planesNeedWar);
    expect(reason(g, fly(2, { scout: 1 }))).toBe('');
    expect(g.provinces[0].planes).toEqual(full({ fighter: 2, bomber: 1 }));
  });

  test('planes move to another own airfield', () => {
    const g = game({ fighter: 2 });
    g.provinces[1].buildings = ['airfield'];
    expect(reason(g, fly(1, { fighter: 2 }))).toBe('');
    land(g);
    expect(g.provinces[1].planes).toEqual(full({ fighter: 2 }));
    expect(g.provinces[0].planes).toBeUndefined();
    expect(air(g)).toEqual([]);
  });

  test('saved and read back', () => {
    const g = game({ scout: 2, fighter: 1 });
    applyOrder(g, { type: 'airPatrol', nation: 0, province: 0, on: true });
    applyOrder(g, fly(2, { scout: 1 }));
    expect(deserialize(serialize(g))).toEqual(g);
    land(g);
    expect(g.sighted).toBeDefined();
    expect(deserialize(serialize(g))).toEqual(g);
    expect(() => deserialize(serialize({ ...g, provinces: g.provinces.map((p) => ({ ...p, planes: { zeppelin: 3 } as never })) }))).toThrow(/planes/);
  });
});

describe('missions', () => {
  test('scouts show the land round the target for a day, planes on the ground too, and come home', () => {
    const g = game({ scout: 1 }, { fighter: 2 });
    const sees = () => viewFor(g, 0).provinces[3];
    expect(sees().visible).toBe(false);
    applyOrder(g, fly(3, { scout: 1 }));
    for (let i = 0; i < planeSteps(g.provinces[0], g.provinces[3], ['scout']); i++) step(g);
    expect(sees()).toMatchObject({ visible: true, buildings: ['airfield'], planes: full({ fighter: 2 }) });
    expect(viewFor(g, 1).provinces[0].planes).toBeUndefined();
    land(g);
    expect(g.provinces[0].planes).toEqual(full({ scout: 1 }));
    for (let i = 0; i < 24 * 6; i++) step(g);
    expect(sees().visible).toBe(false);
    expect(g.sighted).toBeUndefined();
  });

  test('bombers hit troops, buildings and morale, and come home', () => {
    const g = game({ bomber: 10 });
    g.provinces[2].buildings = ['works', 'trade'];
    g.armies = [{ id: 0, owner: 1, hp: { ...noUnits(), infantry: 100 }, at: 2, path: [], progressM: 0, inBattle: false }];
    applyOrder(g, fly(2, { bomber: 10 }));
    land(g);
    const lost = 100 - g.armies[0].hp.infantry;
    expect(lost).toBeGreaterThanOrEqual(64);
    expect(lost).toBeLessThanOrEqual(96);
    expect(g.provinces[2].morale).toBe(60);
    expect(g.provinces[0].planes).toEqual(full({ bomber: 10 }));
    const e = air(g)[0];
    expect(e).toMatchObject({ planes: 10, lost: 0, foes: [1] });
    expect(describeEvent(viewFor(g, 0), e)).toMatch(/^Your planes destroyed \d units.* at P2\.$/);
    expect(describeEvent(viewFor(g, 1), e)).toMatch(/^Planes from /);
  });

  test('peace on the way sends bombers home without a bomb', () => {
    const g = game({ bomber: 2 });
    applyOrder(g, fly(2, { bomber: 2 }));
    g.relations = ['peace'];
    const before = JSON.stringify(g.provinces[2]);
    land(g);
    expect(JSON.stringify(g.provinces[2])).toBe(before);
    expect(g.provinces[0].planes).toEqual(full({ bomber: 2 }));
  });

  test('air defence shoots down about half as many planes as drones', () => {
    let lost = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = game({ bomber: 10 });
      g.rng = seed;
      g.provinces[2].buildings = ['airdefence'];
      g.provinces[2].levels = { airdefence: 2 };
      applyOrder(g, fly(2, { bomber: 10 }));
      land(g);
      lost += 10 - planeCount(g.provinces[0].planes, 'bomber');
    }
    expect(Math.abs(lost / 6 - 25)).toBeLessThan(6);
  });
});

describe('fighters', () => {
  const raid = (ours: Partial<Record<PlaneType, number>>, theirs: Partial<Record<PlaneType, number>>, patrol: boolean, seed = 1) => {
    const g = game(ours, theirs);
    g.rng = seed;
    if (patrol) expect(applyOrder(g, { type: 'airPatrol', nation: 1, province: 3, on: true })).toEqual({ ok: true });
    applyOrder(g, fly(2, ours));
    land(g);
    return { home: g.provinces[0].planes ?? {}, left: g.provinces[3].planes ?? {}, g };
  };
  test('on patrol they stop bombers; at rest they do not; an escort gets them through', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(planesIn(raid({ bomber: 3 }, { fighter: 3 }, true, seed).home)).toBe(0);
      expect(planesIn(raid({ bomber: 3 }, { fighter: 3 }, false, seed).home)).toBe(3);
      expect(raid({ bomber: 3, fighter: 4 }, { fighter: 3 }, true, seed).home.bomber).toBe(36);
    }
  });
  test('only those in reach, and only with fighters', () => {
    const g = game({ bomber: 1 }, { fighter: 3 });
    g.provinces[3].center = [900, 0];
    applyOrder(g, { type: 'airPatrol', nation: 1, province: 3, on: true });
    applyOrder(g, fly(2, { bomber: 1 }));
    land(g);
    expect(g.provinces[0].planes).toEqual(full({ bomber: 1 }));
    expect(reason(game({ bomber: 1 }), { type: 'airPatrol', nation: 0, province: 0, on: true })).toBe(MSG.noFighters);
  });
  test('sent at an airfield they go for the planes on the ground', () => {
    const g = game({ fighter: 6 }, { bomber: 3 });
    g.provinces[3].center = [350, 0];
    applyOrder(g, fly(3, { fighter: 6 }));
    land(g);
    expect(g.provinces[3].planes).toBeUndefined();
    expect(air(g)[0]).toMatchObject({ downed: 3 });
  });
  test('on patrol they catch most drones', () => {
    let shot = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const g = game({}, { fighter: 1 });
      g.rng = seed * 7919;
      g.provinces[3].airPatrol = true;
      g.provinces[0].drones = 1;
      applyOrder(g, { type: 'launchDrone', nation: 0, province: 0, target: 2 });
      g.flights![0].done = g.tick;
      step(g);
      if (g.events.some((e) => e.type === 'drone' && e.result === 'shot')) shot++;
    }
    expect(Math.abs(shot / 2 - 40)).toBeLessThan(12);
  });
  test('the patrol ends with the last fighter', () => {
    const g = game({ fighter: 1 });
    applyOrder(g, { type: 'airPatrol', nation: 0, province: 0, on: true });
    applyOrder(g, fly(2, { fighter: 1 }));
    expect(g.provinces[0].airPatrol).toBeUndefined();
  });
});

describe('on the screen', () => {
  test('the panel offers the planes that reach the province, and an own field its patrol', () => {
    const g = game({ scout: 1, fighter: 1, bomber: 2 });
    const show = (province: number) => {
      const v = viewFor(g, 0), p = v.provinces[province];
      return renderToStaticMarkup(h(SendPlanes, { bases: airBasesFor(v, p), target: p, own: p.owner === 0, onSend: () => undefined }));
    };
    expect(show(2)).toContain('2 bombers');
    expect(show(2)).toContain('Send planes here');
    expect(show(3)).not.toContain('1 fighter'); // 450 km
    expect(show(0)).toBe('');
    expect(renderToStaticMarkup(h(PlanesHere, { planes: g.provinces[0].planes!, onPatrol: () => undefined }))).toContain('Fighters on patrol');
    g.relations = ['peace'];
    expect(show(2)).toContain('1 scout plane');
    expect(show(2)).not.toContain('bombers');
  });
  test('flights are drawn as their heaviest plane; the enemy sees only what comes at it', () => {
    const g = game({ scout: 1, bomber: 1 });
    applyOrder(g, fly(2, { scout: 1, bomber: 1 }));
    expect(flightMarks(viewFor(g, 0)).map((f) => f.kind)).toEqual(['bomber']);
    expect(viewFor(g, 1).flights).toHaveLength(1);
    g.relations = ['peace'];
    expect(viewFor(g, 1).flights).toHaveLength(0);
  });
  test('cards show what a plane is good for', () => {
    const html = renderToStaticMarkup(h(UnitCard, { unit: 'fighter' }));
    expect(html).toContain('Strong against scout plane, bomber, drone');
    expect(html).toContain('Every day: 40 money, 10 oil');
  });
});

test('the computer puts its fighters on patrol and sends its bombers at troops in sight', () => {
  const g = game({}, { fighter: 2, bomber: 2 });
  g.armies = [{ id: 0, owner: 0, hp: { ...noUnits(), infantry: 50 }, at: 1, path: [], progressM: 0, inBattle: false }];
  expect(decideOrders(viewFor(g, 1)).some((o) => o.type === 'fly')).toBe(false); // never at a player
  g.nations[0].isHuman = false;
  const orders = decideOrders(viewFor(g, 1));
  expect(orders).toContainEqual({ type: 'airPatrol', nation: 1, province: 3, on: true });
  expect(orders).toContainEqual({ type: 'fly', nation: 1, province: 3, target: 1, planes: { bomber: 2 } });
  for (const o of orders) if (o.type === 'fly' || o.type === 'airPatrol') expect(applyOrder(g, o)).toEqual({ ok: true });
});
