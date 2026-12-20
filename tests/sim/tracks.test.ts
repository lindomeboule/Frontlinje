import { WORLD } from '../../src/world/world';
import { generateMap } from '../../src/sim/mapgen';
import { hasTrack, trackKind } from '../../src/sim/tracks';
import { createWorldGame } from '../../src/sim/worldSetup';

test('worldTracksAreAboutHalf', () => {
  let land = 0, tracks = 0;
  for (const p of WORLD.provinces)
    for (const l of p.links) {
      if (l.sea) {
        expect(l.track).toBeUndefined();
        continue;
      }
      land++;
      if (l.track) tracks++;
      const back = WORLD.provinces[l.to].links.find((b) => b.to === p.id)!;
      expect(!!back.track).toBe(!!l.track);
    }
  expect(tracks / land).toBeGreaterThan(0.45);
  expect(tracks / land).toBeLessThan(0.55);
});

test('sameTracksEveryMatch', () => {
  const a = createWorldGame(WORLD, { seed: 1, human: null });
  const b = createWorldGame(WORLD, { seed: 99, human: null });
  let tracks = 0;
  for (const p of a.provinces)
    for (const e of p.neighbors) {
      expect(hasTrack(b, p.id, e.to)).toBe(hasTrack(a, p.id, e.to));
      if (hasTrack(a, p.id, e.to)) tracks++;
    }
  expect(tracks).toBeGreaterThan(0);
});

test('trackKindFollowsTerrain', () => {
  const s = createWorldGame(WORLD, { seed: 1, human: null });
  const from = s.provinces.find((p) => p.neighbors.some((e) => hasTrack(s, p.id, e.to)))!;
  const to = s.provinces[from.neighbors.find((e) => hasTrack(s, from.id, e.to))!.to];
  const none = from.neighbors.find((e) => !hasTrack(s, from.id, e.to))!;
  to.terrain = 'mountain';
  from.terrain = 'plain';
  expect(trackKind(s, from.id, to.id)).toBe('mountain');
  expect(trackKind(s, to.id, from.id)).toBe('mountain');
  to.terrain = 'plain';
  from.terrain = 'mountain';
  expect(trackKind(s, from.id, to.id)).toBe('mountain');
  from.terrain = 'forest';
  expect(trackKind(s, from.id, to.id)).toBe('forest');
  from.terrain = 'plain';
  expect(trackKind(s, from.id, to.id)).toBe('forest');
  expect(trackKind(s, from.id, none.to)).toBeNull();
  expect(hasTrack(s, from.id, from.id)).toBe(false);
});

test('mapgenHasTracks', () => {
  const m = generateMap({ rng: 7 }, 60);
  let edges = 0, tracks = 0;
  for (const p of m.provinces)
    for (const e of p.neighbors) {
      edges++;
      if (e.track) tracks++;
      const back = m.provinces[e.to].neighbors.find((b) => b.to === p.id)!;
      expect(!!back.track).toBe(!!e.track);
    }
  expect(tracks / edges).toBeGreaterThan(0.35);
  expect(tracks / edges).toBeLessThan(0.65);
  const again = generateMap({ rng: 7 }, 60);
  expect(again.provinces.map((p) => p.neighbors)).toEqual(m.provinces.map((p) => p.neighbors));
});
