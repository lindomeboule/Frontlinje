import { BUILDINGS, MAX_LEVEL, viewFor } from '../../src/sim';
import { idleArmies, idleProvinces, provincesByGood, readyCount, underWay } from '../../src/game/toDo';
import { tiny } from '../sim/helpers';

test('own provinces that build nothing are listed, the capital first, others not at all', () => {
  expect(idleProvinces(viewFor(tiny(), 0)).map((r) => [r.id, r.ready])).toEqual([[0, true], [1, true]]);
});

test('one that can afford a building comes before one that cannot, and only the first counts on the badge', () => {
  const g = tiny();
  for (const k of ['food', 'wood', 'iron', 'coal', 'oil', 'money'] as const) g.nations[0].stock[k] = 0;
  const rows = idleProvinces(viewFor(g, 0));
  expect(rows.map((r) => r.ready)).toEqual([false, false]);
  expect(readyCount(viewFor(g, 0))).toBe(0);
  expect(readyCount(viewFor(tiny(), 0))).toBe(2);
});

test('a province at work is under way and not idle', () => {
  const g = tiny();
  g.provinces[1].construction = { building: 'barracks', done: 120 };
  g.provinces[0].recruiting = { unit: 'infantry', done: 60 };
  const v = viewFor(g, 0);
  expect(idleProvinces(v).map((r) => r.id)).toEqual([0]);
  // what is done first stands first
  expect(underWay(v).map((r) => [r.id, r.kind])).toEqual([[0, 'recruit'], [1, 'build']]);
  expect(underWay(v)[0].hours).toBeGreaterThan(0);
});

test('a province where everything stands at the top level, or waits for a later day, has nothing to do', () => {
  const g = tiny();
  g.provinces[0].buildings = [...BUILDINGS];
  g.provinces[0].levels = Object.fromEntries(BUILDINGS.map((b) => [b, MAX_LEVEL]));
  expect(idleProvinces(viewFor(g, 0)).map((r) => r.id)).toEqual([1]);
  g.provinces[0].levels = {};
  g.rules = { ...g.rules, levelDays: [5, 12, 22] };
  expect(idleProvinces(viewFor(g, 0)).map((r) => r.id)).toEqual([1]);
});

test('armies that stand still are idle; those that march, fight, dig in, patrol or work are not', () => {
  const v = viewFor(tiny(), 0), a = v.armies.find((x) => x.id === 0)!;
  expect(idleArmies(v)).toEqual([0]);
  for (const busy of [{ path: [1] }, { inBattle: true }, { dugIn: true as const }, { patrol: true as const }, { bombard: 2 }])
    expect(idleArmies({ ...v, armies: [{ ...a, ...busy }] })).toEqual([]);
});

test('provinces are listed by the good they make, and add up to the income of the country', () => {
  const g = tiny();
  g.provinces[1].resource = 'iron';
  g.provinces[1].buildings = ['works', 'factory'];
  g.provinces[1].construction = { building: 'barracks', done: 120 };
  const v = viewFor(g, 0), groups = provincesByGood(v);
  expect(groups.filter((x) => x.provinces.length).map((x) => [x.good, x.provinces.map((p) => p.name)])).toEqual([['food', ['P0']], ['iron', ['P1']]]);
  for (const x of groups) expect(x.perDay).toBe(v.income[x.good]);
  expect(groups.find((x) => x.good === 'iron')!.provinces[0].work.map((w) => w.building)).toEqual(['barracks']);
});
