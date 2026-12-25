import { applyOrder, BUILDINGS, MAX_LEVEL, viewFor } from '../../src/sim';
import { ALL_MOST, allNext, idleArmies, idleProvinces, moraleTrend, provincesByGood, readyCount, underWay } from '../../src/game/toDo';
import { dailyUpdate } from '../../src/sim/economy';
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

test('an idle province has a suggestion: what brings in more, then a second level of it', () => {
  const g = tiny(), next = () => idleProvinces(viewFor(g, 0)).find((r) => r.id === 0)!.next;
  g.provinces[1].buildings = [...g.provinces[1].buildings, 'barracks'];
  g.provinces[0].buildings = [];
  expect(next()).toEqual({ building: 'works', level: 1 });
  g.provinces[0].buildings = ['works', 'trade'];
  expect(next()).toEqual({ building: 'works', level: 2 });
  g.rules = { ...g.rules, levelDays: [5, 12, 22] };
  expect(next()).toEqual({ building: 'hospital', level: 1 });
  g.provinces[1].buildings = g.provinces[1].buildings.filter((b) => b !== 'barracks');
  expect(next()).toEqual({ building: 'barracks', level: 1 });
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

// what the list promises is what the days bring
const settled = (change: (g: ReturnType<typeof tiny>) => void) => {
  const g = tiny();
  change(g);
  const said = provincesByGood(viewFor(g, 0)).flatMap((x) => x.provinces).find((p) => p.id === 1)!;
  for (let day = 0; day < 25; day++) {
    change(g);
    dailyUpdate(g);
  }
  return { said: said.towards, is: g.provinces[1].morale, from: said.morale };
};
test.each([
  ['just taken', 25, []],
  ['a hospital', 60, ['hospital']],
] as const)('morale is said to go where the days take it: %s', (_, morale, buildings) => {
  let first = true;
  const r = settled((g) => {
    if (first) Object.assign(g.provinces[1], { morale, buildings: [...buildings] });
    first = false;
    for (const k of ['food', 'wood', 'iron', 'coal', 'oil', 'money'] as const) g.nations[0].stock[k] = 90000;
  });
  expect(r.said).toBe(r.is);
  expect(r.said).not.toBe(r.from);
});
test('a good that is missing drives morale down to the floor, and says so', () => {
  const change = (g: ReturnType<typeof tiny>) => {
    g.nations[0].stock.food = 0;
    g.armies[0].hp.infantry = 50; // the hungry desert; without an army nothing would be missing
    for (const p of g.provinces) p.resource = 'coal';
  };
  const g = tiny();
  change(g);
  expect(moraleTrend(viewFor(g, 0)).lost).toBe(5);
  const r = settled(change);
  expect([r.said, r.is]).toEqual([40, 40]);
});

test('one press puts the next building of every idle province on the list, and no more than a match takes at once', () => {
  const g = tiny(), v = viewFor(g, 0), all = allNext(v);
  expect(all.map((n) => n.province).sort()).toEqual(idleProvinces(v).map((p) => p.id).sort());
  for (const n of all) expect(applyOrder(g, { type: 'plan', nation: 0, ...n })).toEqual({ ok: true });
  expect(allNext(viewFor(g, 0))).toEqual([]);
  const many = { ...v, provinces: Array.from({ length: 40 }, () => v.provinces[0]) };
  expect(allNext(many)).toHaveLength(ALL_MOST);
  expect(allNext({ ...many, plan: Array.from({ length: 48 }, (_, i) => ({ id: i, province: 1, building: 'works' as const })) }).length).toBeLessThanOrEqual(2);
});
