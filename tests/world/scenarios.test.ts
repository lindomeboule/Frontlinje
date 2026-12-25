import { deserialize, serialize } from '../../src/app/save';
import { decideOrders } from '../../src/ai/simpleAi';
import { calendarDate } from '../../src/game/text';
import { applyOrder, createWorldGame, scoreAll, step, STEPS_PER_DAY, viewFor } from '../../src/sim';
import { SCORE_RULES, SOLO_WIN } from '../../src/sim/balance';
import { layoutOf, MAPS, playableOn, startOwners, worldOf, type MapId } from '../../src/world/scenarios';
import { KEPT_NEIGHBOURS, neighboursOf, seatOf } from '../../src/world/seats';
import { WORLD } from '../../src/world/world';

const game = (map: MapId, human: number | null = null) => createWorldGame(worldOf(map), { seed: 1, human, map, rules: SCORE_RULES });
const id = (name: string) => WORLD.nations.findIndex((n) => n.name === name);
const owner = (map: MapId, province: string) => layoutOf(map).owners[WORLD.provinces.findIndex((p) => p.name === province)];

test('there are eight maps, and the world map is the world as it always was', () => {
  expect(MAPS.map((m) => m.id)).toEqual(['world', 'asia', 'america', 'europe1914', 'russia1918', 'europe1939', 'states', 'vikings878']);
  expect(startOwners()).toEqual(WORLD.provinces.map((p) => p.nation));
  expect(createWorldGame(WORLD, { seed: 1, human: 0, map: 'world' })).toEqual(createWorldGame(WORLD, { seed: 1, human: 0 }));
});

describe.each(MAPS.map((m) => m.id))('%s', (map) => {
  const l = layoutOf(map);
  test('its land hangs together, and every country has its capital on land of its own', () => {
    const inside = l.owners.flatMap((o, p) => (o >= 0 ? [p] : [])), seen = new Set([inside[0]]), queue = [inside[0]];
    while (queue.length) for (const k of worldOf(map).provinces[queue.pop()!].links) if (l.owners[k.to] >= 0 && !seen.has(k.to)) seen.add(k.to), queue.push(k.to);
    expect(seen.size).toBe(inside.length);
    const g = game(map);
    for (const n of g.nations) {
      expect(n.alive).toBe(l.sizes[n.id] > 0);
      if (n.alive) expect(g.provinces[n.capital].owner).toBe(n.id);
    }
    expect(new Set(l.nations.map((n) => l.names[n])).size).toBe(l.nations.length);
  });

  test('about as many can play as it says, each with two computer neighbours', () => {
    let best = 0;
    for (let k = 0; k < 25; k++) {
      const taken = new Set<number>();
      for (const n of l.nations.filter((n) => playableOn(n, map)).sort((a, b) => ((a * 7919 + k * 104729) % 211) - ((b * 7919 + k * 104729) % 211))) if (seatOf(n, taken, map) === 'free') taken.add(n);
      for (const n of taken) expect([...neighboursOf(n, map)].filter((o) => !taken.has(o)).length).toBeGreaterThanOrEqual(KEPT_NEIGHBOURS);
      best = Math.max(best, taken.size);
    }
    expect(best).toBeGreaterThanOrEqual(l.info.maxPlayers);
  });

  test('nobody begins near a win, a save keeps it, and the land outside stays out of the game', () => {
    const g = game(map);
    expect(Math.max(...scoreAll(g).map((s) => s.total))).toBeLessThan(SOLO_WIN * 0.55);
    expect(deserialize(serialize(g))).toEqual(g);
    if (map === 'world') return;
    const outside = g.provinces.filter((p) => p.out).map((p) => p.id), before = outside.map((p) => g.provinces[p].owner);
    for (let i = 0; i < STEPS_PER_DAY * 3; i++) {
      if (i % 24 === 0) for (const n of g.nations) if (n.alive) for (const o of decideOrders(viewFor(g, n.id, true))) applyOrder(g, o);
      step(g);
    }
    expect(outside.map((p) => g.provinces[p].owner)).toEqual(before);
    expect(g.armies.every((a) => !g.provinces[a.at].out)).toBe(true);
    const v = viewFor(g, l.nations[0]);
    expect(v.map).toBe(map);
    expect(v.provinces.some((p) => p.out && p.visible)).toBe(false);
  });
});

test('the countries of another year have their land, names and dates', () => {
  expect(layoutOf('europe1914').names[id('Austria')]).toBe('Austria-Hungary');
  expect(owner('europe1914', 'Lorraine')).toBe(id('Germany'));
  expect(owner('europe1914', 'Galicia')).toBe(id('Austria'));
  expect(owner('europe1914', 'Masovia')).toBe(id('Russia'));
  expect(owner('russia1918', 'Muscovy')).toBe(id('Russia'));
  expect(owner('europe1939', 'Galicia')).toBe(id('Poland'));
  expect(owner('europe1939', 'Guiana')).toBe(-1);
  expect(calendarDate(0)).toBe('1 January 1910');
  expect(calendarDate(0, 'europe1914')).toBe('1 August 1914');
  expect(calendarDate(STEPS_PER_DAY * 30, 'europe1939')).toBe('1 October 1939');
});

test('the countries people can lead begin with about the same income, however large they are', () => {
  for (const { id: map } of MAPS.slice(1)) {
    const g = game(map), rich = layoutOf(map).nations.filter((n) => playableOn(n, map)).map((n) => g.provinces.reduce((s, p) => s + (p.owner === n ? (p.rich ?? 100) : 0), 0));
    expect(Math.min(...rich)).toBeGreaterThanOrEqual(1100);
    expect(Math.max(...rich)).toBeLessThanOrEqual(1700);
  }
});
