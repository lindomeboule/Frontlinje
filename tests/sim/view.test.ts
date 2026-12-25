import { noUnits } from '../../src/sim';
import { compactView } from '../../src/match/compact';
import { viewFor } from '../../src/sim';
import { SCORE_RULES } from '../../src/sim/balance';
import { scoreDay } from '../../src/sim/score';
import { createWorldGame } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';
import { place, tiny } from './helpers';

test('sees own and adjacent provinces, not distant ones', () => {
  const v = viewFor(tiny(), 0);
  expect(v.provinces.map((p) => p.visible)).toEqual([true, true, true, false]);
  expect(v.provinces[3].morale).toBeNull();
  expect(v.provinces[2].morale).toBe(80);
  expect(v.provinces[3].owner).toBe(1);
  expect(v.me).toBe(0);
});

test('hides enemy armies outside visible provinces and shows them inside', () => {
  const g = tiny();
  expect(viewFor(g, 0).armies.map((a) => a.id)).toEqual([0]);
  place(g, 1, 2);
  expect(viewFor(g, 0).armies.map((a) => a.id)).toEqual([0, 1]);
  expect(viewFor(g, 0).armies[1]).toMatchObject({ owner: 1, size: 'small', at: 2 });
});

test('an own army far from home reveals the province it stands in', () => {
  const g = tiny();
  g.provinces.push({ ...g.provinces[3], id: 4, name: 'P4', center: [120, 0], neighbors: [{ to: 3, km: 30 }] });
  g.provinces[3].neighbors.push({ to: 4, km: 30 });
  expect(viewFor(g, 0).provinces[4].visible).toBe(false);
  place(g, 0, 4);
  expect(viewFor(g, 0).provinces[4].visible).toBe(true);
});

test('enemy path is cut to the next province, own path is whole', () => {
  const g = tiny();
  place(g, 1, 2);
  g.armies[1].path = [1, 0];
  g.armies[0].path = [1, 2, 3];
  const v = viewFor(g, 0);
  expect(v.armies.find((a) => a.id === 1)!.path).toEqual([1]);
  expect(v.armies.find((a) => a.id === 0)!.path).toEqual([1, 2, 3]);
});

test('events: own and visible ones are included, distant ones are not', () => {
  const g = tiny();
  g.events.push(
    { tick: 1, type: 'arrived', nation: 1, army: 1, province: 3 },
    { tick: 2, type: 'arrived', nation: 0, army: 0, province: 1 },
    { tick: 3, type: 'battle', nations: [0, 1], province: 3 },
    { tick: 4, type: 'eliminated', nation: 1 },
  );
  expect(viewFor(g, 0).events.map((e) => e.tick)).toEqual([2, 3, 4]);
});

test('nation summaries count provinces', () => {
  expect(viewFor(tiny(), 0).nations.map((n) => n.provinces)).toEqual([2, 2]);
});

test('view is a copy', () => {
  const g = tiny();
  const v = viewFor(g, 0);
  v.provinces[0].owner = 1;
  v.provinces[0].neighbors.pop();
  v.armies[0].units = 99;
  v.armies[0].path.push(3);
  expect(g.provinces[0].owner).toBe(0);
  expect(g.provinces[0].neighbors.length).toBe(1);
  expect(g.armies[0].path).toEqual([]);
});

test('eliminated or unknown nation still gets a view', () => {
  const g = tiny();
  g.nations[1].alive = false;
  g.provinces[2].owner = 0;
  g.provinces[3].owner = 0;
  g.armies.pop();
  expect(viewFor(g, 1).armies).toEqual([]);
  expect(viewFor(g, 1).provinces.every((p) => !p.visible)).toBe(true);
  expect(() => viewFor(g, 99)).not.toThrow();
});

// ---- stage 2 ----
test('a nation sees its own stock and nobody else\'s', () => {
  const g = tiny();
  g.nations[0].stock.food = 70;
  g.nations[1].stock.food = 990;
  const v = viewFor(g, 0);
  expect(v.stock).toEqual(g.nations[0].stock);
  expect(v.stock).not.toBe(g.nations[0].stock);
  expect(JSON.stringify(v.nations)).not.toContain('stock');
  expect(JSON.stringify(v)).not.toContain('99');
});

test('buildings and work in progress are hidden where the nation cannot see', () => {
  const g = tiny();
  g.provinces[3].buildings = ['fortress'];
  g.provinces[3].construction = { building: 'factory', done: 500 };
  g.provinces[2].buildings = ['barracks'];
  g.provinces[2].recruiting = { unit: 'infantry', done: 500 };
  g.provinces[1].construction = { building: 'railway', done: 500 };
  const v = viewFor(g, 0);
  expect(v.provinces[3].buildings).toEqual([]); // out of sight
  expect(v.provinces[3].construction).toBeNull();
  expect(v.provinces[2].buildings).toEqual(['barracks']); // in sight, not ours
  expect(v.provinces[2].recruiting).toBeNull();
  expect(v.provinces[1].construction).toEqual({ building: 'railway', done: 500 });
  expect(v.provinces[3].resource).toBe('food');
});

test('armies show what they are made of, their speed and what the nation eats and earns', () => {
  const g = tiny();
  g.armies[0].hp = { ...noUnits(), infantry: 25, cavalry: 0, artillery: 8, armored: 0 };
  const v = viewFor(g, 0);
  expect(v.armies.find((a) => a.id === 0)).toMatchObject({ units: 4, composition: { ...noUnits(), infantry: 3, cavalry: 0, artillery: 1, armored: 0 }, speedM: 8000 });
  expect(v.upkeep).toBe(40);
  expect(v.income).toEqual({ food: 158, wood: 0, iron: 0, coal: 0, oil: 0, money: 159 - (30 + 30) }); // three infantry and a gun are paid
});

test('every nation sees every total, and only its own six parts', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: 0, rules: SCORE_RULES });
  scoreDay(g);
  expect(g.scores.length).toBe(g.nations.length);
  const before = JSON.parse(JSON.stringify(g.scores));
  const v = viewFor(g, 3);
  expect(v.scores).toEqual(g.scores.map((c) => ({ total: c.total })));
  expect(v.myScore).toEqual(g.scores[3]);
  expect(v.myScore).not.toBe(g.scores[3]);
  v.scores[0].total += 100;
  v.myScore!.land += 1;
  v.scores.pop();
  expect(g.scores).toEqual(before);
  expect(v.rules).toEqual(g.rules);
  expect(v.rules).not.toBe(g.rules);
  v.rules.lastDay = 1;
  expect(g.rules).toEqual(SCORE_RULES);
});

test('no other nation\'s score parts reach a view, not even in its compact form', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: 0, rules: SCORE_RULES });
  scoreDay(g);
  // every card distinct, so a leaked one could be told from the viewer's own
  g.scores = g.scores.map((_, i) => {
    const c = { land: i % 97, building: (i * 7) % 89, army: (i * 3) % 83, morale: (i * 5) % 79, economy: (i * 13) % 71 };
    return { ...c, total: c.land + c.building + c.army + c.morale + c.economy };
  });
  const me = 3;
  const v = viewFor(g, me);
  // every object in the serialized view that carries score parts: only the viewer's own card
  const parts = ['land', 'building', 'army', 'morale', 'economy'];
  const cards: string[] = [];
  const walk = (x: unknown, path: string): void => {
    if (typeof x !== 'object' || x === null) return;
    if ('total' in x && parts.some((k) => k in x)) cards.push(path);
    for (const [k, val] of Object.entries(x)) walk(val, `${path}.${k}`);
  };
  walk(JSON.parse(JSON.stringify(compactView(v))), 'view');
  expect(cards).toEqual(['view.myScore']);
  // and no other nation's card shows up as a sequence of its part values either
  const text = JSON.stringify(compactView(v));
  for (const [id, c] of g.scores.entries()) {
    if (id === me) continue;
    expect(text).not.toContain(parts.map((k) => `"${k}":${c[k as keyof typeof c]}`).join(','));
  }
  for (const c of v.scores) expect(Object.keys(c)).toEqual(['total']);
  // before the first day is scored there is nothing
  const fresh = viewFor(createWorldGame(WORLD, { seed: 1, human: 0, rules: SCORE_RULES }), me);
  expect(fresh.scores).toEqual([]);
  expect(fresh.myScore).toBeNull();
});

test('stepM, pontoon and the near-only paces', () => {
  const g = tiny();
  for (const [p, q] of [[0, 1], [1, 0]]) g.provinces[p].neighbors.find((n) => n.to === q)!.river = true;
  const a = g.armies[0];
  a.hp = { ...noUnits(), infantry: 90, engineer: 10 };
  a.path = [1];
  a.progressM = 100;
  const enemy = viewFor(g, 1).armies.find((v) => v.id === 0)!;
  expect(enemy.pontoon).toBe(true);
  expect(enemy.stepM).toBe(30000);
  const own = viewFor(g, 0).armies.find((v) => v.id === 0)!;
  expect(own.trackSpeedM).toBe(5250);
  expect(own.bridged).toBe(true);
  expect(own.speedM).toBe(10500);
  // a far view of the army hides its make-up (no pace) but still shows the bridge: a pontoon is a physical thing
  expect(enemy.speedM).toBeUndefined();
  expect(enemy.pontoon).toBe(true);
  g.armies[0].path = [];
  expect(viewFor(g, 0).armies[0].stepM).toBe(0);
  // the paces show only where the exact make-up does
  for (const v of viewFor(g, 1).armies) expect(v.trackSpeedM !== undefined).toBe(v.speedM !== undefined);
  for (const v of viewFor(g, 1).armies) expect(v.bridged !== undefined).toBe(v.speedM !== undefined);
});
