import { createGame } from '../../src/sim/setup';
import { unitCount } from '../../src/sim/types';

test.each([[6, 7], [100, 6]])('%i nations x %i: every province owned, territories connected', (n, ppn) => {
  const g = createGame({ seed: 1, nations: n, provincesPerNation: ppn });
  expect(g.provinces.length).toBe(n * ppn);
  expect(g.provinces.every((p) => p.owner >= 0 && p.owner < n)).toBe(true);
  for (const nat of g.nations) {
    const mine = g.provinces.filter((p) => p.owner === nat.id);
    expect(mine.length).toBeGreaterThanOrEqual(1);
    expect(g.provinces[nat.capital].owner).toBe(nat.id);
    const seen = new Set([nat.capital]);
    const q = [nat.capital];
    while (q.length)
      for (const e of g.provinces[q.pop()!].neighbors)
        if (g.provinces[e.to].owner === nat.id && !seen.has(e.to)) {
          seen.add(e.to);
          q.push(e.to);
        }
    expect(seen.size).toBe(mine.length);
  }
});

test('nations get similar sized territories with 6 nations', () => {
  const g = createGame({ seed: 1, nations: 6 });
  for (const nat of g.nations) {
    const size = g.provinces.filter((p) => p.owner === nat.id).length;
    expect(size).toBeGreaterThanOrEqual(4);
    expect(size).toBeLessThanOrEqual(10);
  }
});

test('each nation starts with one army of 5 units standing in its capital', () => {
  const g = createGame({ seed: 1, nations: 6 });
  expect(g.armies.length).toBe(6);
  for (const a of g.armies) {
    expect(a.at).toBe(g.nations[a.owner].capital);
    expect(unitCount(a)).toBe(5);
    expect(a.path).toEqual([]);
  }
});

test('nations have unique names and capitals', () => {
  const g = createGame({ seed: 1, nations: 100, provincesPerNation: 6 });
  expect(new Set(g.nations.map((n) => n.name)).size).toBe(100);
  expect(new Set(g.nations.map((n) => n.capital)).size).toBe(100);
});

test('only the chosen nation is human; null means none', () => {
  expect(createGame({ seed: 1, nations: 6 }).nations.filter((n) => n.isHuman).map((n) => n.id)).toEqual([0]);
  expect(createGame({ seed: 1, nations: 6, humanNation: null }).nations.some((n) => n.isHuman)).toBe(false);
});

test('state survives a JSON round trip unchanged', () => {
  const g = createGame({ seed: 9, nations: 6 });
  expect(JSON.parse(JSON.stringify(g))).toEqual(g);
});

test('rejects bad sizes', () => {
  for (const n of [1, 101, 2.5, NaN]) expect(() => createGame({ seed: 1, nations: n })).toThrow();
  expect(() => createGame({ seed: 1, nations: 6, provincesPerNation: 1 })).toThrow();
});

// ---- stage 2: fair starts ----
test.each([[6, 7], [12, 7], [100, 6]])('%i nations: start areas are about the same size and hang together', (nations, per) => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = createGame({ seed, nations, provincesPerNation: per });
    const sizes = g.nations.map((n) => g.provinces.filter((p) => p.owner === n.id).length);
    expect([seed, Math.max(...sizes) - Math.min(...sizes) <= (nations > 6 ? 3 : 2)]).toEqual([seed, true]);
    for (const n of g.nations) {
      expect(g.provinces[n.capital].owner).toBe(n.id);
      const seen = new Set([n.capital]);
      const queue = [n.capital];
      while (queue.length)
        for (const e of g.provinces[queue.pop()!].neighbors)
          if (g.provinces[e.to].owner === n.id && !seen.has(e.to)) {
            seen.add(e.to);
            queue.push(e.to);
          }
      expect(seen.size).toBe(sizes[n.id]);
    }
  }
});
