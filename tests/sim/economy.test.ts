import { noUnits } from '../../src/sim';
import { applyOrder, createGame, step, unitCount } from '../../src/sim';
import { STEPS_PER_DAY } from '../../src/sim/balance';
import type { GameState, Order } from '../../src/sim/types';
import { place, runWithAi, tiny } from './helpers';

const day = (g: GameState) => {
  for (let i = 0; i < STEPS_PER_DAY; i++) step(g);
};
const poor = () => ({ food: 0, wood: 0, iron: 0, coal: 0, oil: 0, money: 0 });

test('a new game: start stock, a barracks in every capital, every province yields something', () => {
  const g = createGame({ seed: 3, nations: 6 });
  for (const n of g.nations) {
    expect(n.stock).toEqual({ food: 600, wood: 600, iron: 400, coal: 300, oil: 200, money: 2000 });
    expect(g.provinces[n.capital].buildings).toEqual(['barracks']);
  }
  expect(g.provinces.filter((p) => p.buildings.length).length).toBe(6);
  for (const p of g.provinces) expect(['food', 'wood', 'iron', 'coal', 'oil']).toContain(p.resource);
  expect(new Set(createGame({ seed: 2, nations: 100, provincesPerNation: 6 }).provinces.map((p) => p.resource)).size).toBe(5);
});

test('each day a province yields its resource and money in proportion to morale; units eat', () => {
  const g = tiny();
  g.nations[0].stock = { ...poor(), food: 200 };
  g.provinces[0].resource = 'iron'; // morale 80 -> 8 iron
  g.provinces[1].resource = 'food';
  g.provinces[1].morale = 50; // -> 5 food (morale is read before it recovers)
  day(g);
  // the country is not at its best (morale 65 in all) and no land is quite like another; five units eat 50 and are paid 50
  expect(g.nations[0].stock).toEqual({ food: 197, wood: 0, iron: 76, coal: 0, oil: 0, money: 73 });
  expect(g.provinces[1].morale).toBe(55);
});

test('no more free units in the capital', () => {
  const g = tiny();
  day(g);
  expect(g.armies.map(unitCount)).toEqual([5, 5]);
});

test('a factory raises the yield of its province by half', () => {
  const g = tiny();
  g.nations[0].stock = poor();
  g.provinces[0].resource = 'coal';
  g.provinces[0].morale = 100;
  g.provinces[0].buildings = ['factory'];
  g.provinces[1].resource = 'wood';
  g.provinces[1].morale = 100;
  g.nations[0].stock.food = 50;
  day(g);
  // the factory burns 20 coal and needs 10 timber
  expect(g.nations[0].stock.coal).toBe(167 - 20);
  expect(g.nations[0].stock.wood).toBe(106 - 10);
});

test('a nation that cannot feed its units starves: food stays at zero and morale falls everywhere', () => {
  const g = tiny();
  g.relations = ['peace'];
  g.nations[0].stock = poor();
  g.provinces[0].resource = 'wood';
  g.provinces[1].resource = 'wood';
  day(g);
  expect(g.nations[0].stock.food).toBe(0);
  expect(g.provinces[0].morale).toBe(75);
  expect(g.provinces[1].morale).toBe(75);
  expect(g.provinces[2].morale).toBe(80);
  expect(g.events.some((e) => e.type === 'starving' && e.nation === 0)).toBe(true);
  for (let i = 0; i < 20; i++) day(g);
  // starvation lowers morale only down to 40; the units that could not be fed have deserted
  expect(g.armies.filter((a) => a.owner === 0)).toEqual([]);
  expect(g.provinces[0].morale).toBeGreaterThanOrEqual(40);
});

test('a province in uproar yields nothing and its work is cancelled', () => {
  let uprisings = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = tiny();
    g.rng = seed;
    g.nations[0].stock = { ...poor(), food: 1000 };
    g.provinces[1].morale = 10;
    g.provinces[1].resource = 'oil';
    g.provinces[1].construction = { building: 'fortress', done: 99999 };
    g.provinces[1].recruiting = { unit: 'infantry', done: 99999 };
    day(g);
    const rose = g.events.some((e) => e.type === 'uprising' && e.province === 1);
    if (rose) uprisings++;
    expect(g.nations[0].stock.oil).toBe(rose ? 0 : 9);
    expect(g.provinces[1].construction === null).toBe(rose);
    expect(g.provinces[1].recruiting === null).toBe(rose);
  }
  expect(uprisings).toBeGreaterThan(3);
  expect(uprisings).toBeLessThan(20);
});

// ---- building ----

const build = (g: GameState, province: number, building: string, nation = 0) =>
  applyOrder(g, { type: 'build', nation, province, building } as Order);
const recruit = (g: GameState, province: number, unit: string, nation = 0) =>
  applyOrder(g, { type: 'recruit', nation, province, unit } as Order);

test('building costs resources at once and the building stands when the time is up', () => {
  const g = tiny();
  expect(build(g, 1, 'barracks')).toEqual({ ok: true });
  expect(g.nations[0].stock).toMatchObject({ wood: 9600, money: 9400, iron: 10000 });
  expect(g.provinces[1].construction).toEqual({ building: 'barracks', done: 144 });
  for (let i = 0; i < 143; i++) step(g);
  expect(g.provinces[1].buildings).toEqual([]);
  step(g);
  expect(g.provinces[1].buildings).toEqual(['barracks']);
  expect(g.provinces[1].construction).toBeNull();
  expect(g.events.some((e) => e.type === 'built' && e.province === 1 && e.building === 'barracks')).toBe(true);
});

test('buildings are kept in a fixed order', () => {
  const g = tiny();
  g.provinces[0].buildings = ['railway'];
  build(g, 0, 'barracks');
  for (let i = 0; i < 144; i++) step(g);
  expect(g.provinces[0].buildings).toEqual(['barracks', 'railway']);
});

type Prep = (g: GameState) => unknown;
const none: Prep = () => {};
const refusals: [string, Prep, (g: GameState) => { ok: boolean }][] = [
  ['another nation\'s province', none, (g) => build(g, 2, 'barracks')],
  ['a province that does not exist', none, (g) => build(g, 99, 'barracks')],
  ['a fractional province', none, (g) => build(g, 1.5, 'barracks')],
  ['an unknown building', none, (g) => build(g, 1, 'castle')],
  ['a building called __proto__', none, (g) => build(g, 1, '__proto__')],
  ['a building called constructor', none, (g) => build(g, 1, 'constructor')],
  ['a building at its highest level', (g) => ((g.provinces[1].buildings = ['barracks']), (g.provinces[1].levels = { barracks: 4 })), (g) => build(g, 1, 'barracks')],
  ['a province with a full building queue', (g) => { for (let i = 0; i < 3; i++) build(g, 1, 'barracks'); }, (g) => build(g, 1, 'factory')],
  ['a nation that cannot pay', (g) => (g.nations[0].stock.wood = 390), (g) => build(g, 1, 'barracks')],
  ['a missing province field', none, (g) => applyOrder(g, { type: 'build', nation: 0, building: 'barracks' } as unknown as Order)],
  ['recruiting without the building', none, (g) => recruit(g, 1, 'infantry')],
  ['recruiting an unknown unit', (g) => (g.provinces[1].buildings = ['barracks']), (g) => recruit(g, 1, 'dragon')],
  ['recruiting a unit called null', (g) => (g.provinces[1].buildings = ['barracks']), (g) => applyOrder(g, { type: 'recruit', nation: 0, province: 1, unit: null } as unknown as Order)],
  ['recruiting tanks in a barracks', (g) => (g.provinces[1].buildings = ['barracks']), (g) => recruit(g, 1, 'armored')],
  ['recruiting what it cannot pay', (g) => ((g.provinces[1].buildings = ['barracks']), (g.nations[0].stock.money = 190)), (g) => recruit(g, 1, 'infantry')],
  ['a province with a full recruiting queue', (g) => { g.provinces[1].buildings = ['barracks']; for (let i = 0; i < 3; i++) recruit(g, 1, 'infantry'); }, (g) => recruit(g, 1, 'cavalry')],
  ['recruiting in another nation\'s province', (g) => (g.provinces[2].buildings = ['barracks']), (g) => recruit(g, 2, 'infantry')],
];
test.each(refusals)('refuses %s and leaves everything as it was', (_name, prep, act) => {
  const g = tiny();
  prep(g);
  const before = JSON.stringify(g);
  const result = act(g);
  expect(result.ok).toBe(false);
  expect((result as unknown as { reason: string }).reason.length).toBeGreaterThan(3);
  expect(JSON.stringify(g)).toBe(before);
});

test('a refused order does not take any resources', () => {
  const g = tiny();
  g.nations[0].stock.money = 590;
  const before = JSON.stringify(g);
  expect(build(g, 1, 'barracks').ok).toBe(false);
  expect(JSON.stringify(g)).toBe(before);
  g.provinces[1].buildings = ['barracks'];
  g.nations[0].stock.food = 90;
  const before2 = JSON.stringify(g);
  expect(recruit(g, 1, 'infantry').ok).toBe(false);
  expect(JSON.stringify(g)).toBe(before2);
});

// ---- recruiting ----

test('a recruited unit joins the army standing in the province', () => {
  const g = tiny();
  g.provinces[0].buildings = ['barracks'];
  expect(recruit(g, 0, 'cavalry')).toEqual({ ok: true });
  expect(g.nations[0].stock).toMatchObject({ food: 9800, money: 9600 });
  for (let i = 0; i < 216; i++) step(g);
  expect(g.armies[0].hp).toEqual({ ...noUnits(), infantry: 50, cavalry: 12, artillery: 0, armored: 0 });
  expect(g.provinces[0].recruiting).toBeNull();
  expect(g.events.some((e) => e.type === 'recruited' && e.unit === 'cavalry')).toBe(true);
});

test('with no army at home the recruit becomes a new army; artillery needs a factory, armoured cars a better one', () => {
  const g = tiny();
  g.provinces[1].buildings = ['factory'];
  expect(recruit(g, 1, 'armored').ok).toBe(false);
  g.provinces[1].levels = { factory: 2 };
  expect(recruit(g, 1, 'infantry').ok).toBe(false);
  expect(recruit(g, 1, 'armored')).toEqual({ ok: true });
  expect(g.nations[0].stock).toMatchObject({ iron: 9700, oil: 9700, money: 9100 });
  for (let i = 0; i < 432; i++) step(g);
  const fresh = g.armies.find((a) => a.at === 1)!;
  expect(fresh.owner).toBe(0);
  expect(fresh.hp).toEqual({ ...noUnits(), infantry: 0, cavalry: 0, artillery: 0, armored: 16 });
});

test('a province taken by the enemy keeps its buildings but loses work in progress', () => {
  const g = tiny();
  g.provinces[1].buildings = ['barracks'];
  recruit(g, 1, 'infantry');
  build(g, 1, 'fortress');
  place(g, 1, 1); // enemy walks in unopposed
  step(g);
  expect(g.provinces[1].owner).toBe(1);
  expect(g.provinces[1].buildings).toEqual(['barracks']);
  expect(g.provinces[1].construction).toBeNull();
  expect(g.provinces[1].recruiting).toBeNull();
  for (let i = 0; i < 500; i++) step(g);
  expect(g.armies.filter((a) => a.owner === 0).map(unitCount)).toEqual([5]);
});

test('long games with the computer playing: stocks stay whole and never negative, and somebody wins', () => {
  for (const seed of [1, 2, 3]) {
    const g = createGame({ seed, nations: 6, humanNation: null });
    g.rules = { ...g.rules, challenge: true };
    for (let d = 0; d < 400 && g.winner === null; d++) {
      runWithAi(g, STEPS_PER_DAY);
      for (const n of g.nations) for (const v of Object.values(n.stock)) expect(Number.isInteger(v) && v >= 0).toBe(true);
      for (const p of g.provinces) expect(p.morale >= 0 && p.morale <= 100).toBe(true);
    }
    expect(g.winner).not.toBeNull();
  }
});

// ---- review fixes: starvation is not a trap ----

test('units a starving nation cannot feed desert: half of the unfed ones each day, at least one', () => {
  const g = tiny();
  g.nations[0].stock = { ...poor(), food: 0 };
  g.provinces[0].resource = 'wood';
  g.provinces[1].resource = 'wood';
  g.armies[0].hp = { ...noUnits(), infantry: 30, cavalry: 0, artillery: 16, armored: 0 }; // 5 units, nothing to eat
  day(g);
  // 5 unfed -> 3 desert; the cheapest units go first
  expect(g.armies[0].hp).toEqual({ ...noUnits(), infantry: 0, cavalry: 0, artillery: 16, armored: 0 });
  const starving = g.events.find((e) => e.type === 'starving');
  expect(starving).toMatchObject({ nation: 0, deserted: 3 });
  day(g); // 2 unfed -> 1 deserts
  expect(g.armies[0].hp).toEqual({ ...noUnits(), infantry: 0, cavalry: 0, artillery: 8, armored: 0 });
  day(g); // 1 unfed -> 1 deserts, the army is gone
  expect(g.armies.filter((a) => a.owner === 0)).toEqual([]);
  day(g); // nobody left to feed: no longer starving, morale recovers
  expect(g.provinces[0].morale).toBe(55);
});

test('a starving nation can recover once desertions bring the army down to what it can feed', () => {
  const g = tiny();
  g.nations[0].stock = { ...poor(), food: 0 };
  g.provinces[0].resource = 'food'; // 8 food a day at morale 80
  g.provinces[1].resource = 'wood';
  g.armies[0].hp = { ...noUnits(), infantry: 200, cavalry: 0, artillery: 0, armored: 0 }; // 20 units
  for (let d = 0; d < 30; d++) day(g);
  expect(g.events.filter((e) => e.type === 'starving').length).toBeLessThan(10);
  expect(g.provinces[0].morale).toBeGreaterThan(40);
  expect(unitCount(g.armies[0])).toBeGreaterThan(0);
});

test('every nation starts with at least one province that yields food', () => {
  for (const [nations, per, seeds] of [[2, 2, 40], [2, 7, 40], [6, 7, 40], [20, 7, 10], [100, 6, 2]])
    for (let seed = 1; seed <= seeds; seed++) {
      const g = createGame({ seed, nations, provincesPerNation: per });
      for (const n of g.nations)
        expect([nations, seed, n.id, g.provinces.some((p) => p.owner === n.id && p.resource === 'food')]).toEqual([nations, seed, n.id, true]);
    }
});
