import { createGame } from '../../src/sim';
import { SAIL_MAX_KM } from '../../src/sim/balance';
import { segmentsCross } from '../../src/sim/rivers';
import { createWorldGame, refreshFromWorld } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';
import type { GameState } from '../../src/sim/types';

function same(g: GameState) {
  g.provinces.forEach((p, i) => {
    const wp = WORLD.provinces[i];
    for (const e of p.neighbors) {
      const l = wp.links.find((k) => k.to === e.to)!;
      expect(e.river).toBe(l.river);
      expect(e.sea).toBe(l.sea);
      expect(e.track).toBe(l.track);
    }
    expect(p.sails).toEqual(wp.sails);
    expect('sails' in p).toBe(wp.sails !== undefined);
  });
}

test('a world game carries rivers, sea links and sailing reach', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: null });
  same(g);
  expect(g.provinces.some((p) => p.neighbors.some((e) => e.river))).toBe(true);
  expect(g.provinces.some((p) => p.neighbors.some((e) => e.sea))).toBe(true);
  expect(g.provinces.some((p) => p.sails && p.sails.length > 0)).toBe(true);
  // a copy, not the world's own array
  const withSails = g.provinces.find((p) => p.sails)!;
  expect(withSails.sails).not.toBe(WORLD.provinces[withSails.id].sails);
});

test('refreshFromWorld adds the flags to an old game', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: null });
  for (const p of g.provinces) {
    delete p.sails;
    for (const e of p.neighbors) {
      delete e.river;
      delete e.sea;
    }
  }
  refreshFromWorld(g);
  same(g);
  // stale flags go
  g.provinces[0].neighbors[0].river = true;
  const l = WORLD.provinces[0].links[0];
  if (!l.river) {
    refreshFromWorld(g);
    expect(g.provinces[0].neighbors[0].river).toBeUndefined();
  }
  g.provinces[0].sails = [999];
  refreshFromWorld(g);
  same(g);
});

test('segmentsCross counts only proper crossings', () => {
  expect(segmentsCross([0, 0], [10, 10], [0, 10], [10, 0])).toBe(true);
  expect(segmentsCross([0, 0], [10, 0], [0, 5], [10, 5])).toBe(false);
  // touching ends and collinear overlap do not count
  expect(segmentsCross([0, 0], [10, 0], [10, 0], [10, 10])).toBe(false);
  expect(segmentsCross([0, 0], [10, 0], [5, 0], [15, 0])).toBe(false);
  expect(segmentsCross([0, 0], [10, 0], [5, 0], [5, 10])).toBe(false);
});

test('generated maps have rivers and reach', () => {
  const g = createGame({ seed: 3, nations: 6, humanNation: null });
  let rivers = 0;
  for (const p of g.provinces)
    for (const e of p.neighbors)
      if (e.river) {
        rivers++;
        expect(g.provinces[e.to].neighbors.find((b) => b.to === p.id)!.river).toBe(true);
      }
  expect(rivers).toBeGreaterThan(0);
  const dist = (a: number, b: number) =>
    Math.hypot(g.provinces[a].center[0] - g.provinces[b].center[0], g.provinces[a].center[1] - g.provinces[b].center[1]);
  const coasts = g.provinces.filter((p) => p.terrain === 'coast');
  for (const p of g.provinces) {
    if (p.terrain !== 'coast') expect(p.sails).toBeUndefined();
    else {
      const reach = coasts.filter((o) => o.id !== p.id && dist(p.id, o.id) <= SAIL_MAX_KM).map((o) => o.id);
      expect(p.sails).toEqual(reach.length ? reach : undefined);
    }
  }
  // the shared stream is untouched: same provinces, same rng as before rivers existed
  const key = g.provinces.map((p) => `${p.owner}${p.terrain[0]}${p.resource[0]}`).join(',');
  let h = 0;
  for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  expect(g.provinces.length).toBe(42);
  expect(h).toBe(-1962648398);
  expect(g.rng).toBe(73933591);
});
