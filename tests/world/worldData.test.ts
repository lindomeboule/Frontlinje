import { createHash } from 'node:crypto';
import { WORLD } from '../../src/world/world';
import data from '../../src/world/worldData.json';
import { englishNationName } from '../../scripts/world-names.mjs';

const { nations, provinces } = WORLD;

test('the world has 175 nations of exactly eight provinces each', () => {
  expect(nations.length).toBe(175);
  expect(provinces.length).toBe(1400);
  for (const n of nations) expect([n.name, n.provinces.length]).toEqual([n.name, 8]);
});

test('every nation owns its provinces and every province belongs to exactly one nation', () => {
  const seen = new Set<number>();
  nations.forEach((n, id) => {
    expect(n.provinces.length).toBeGreaterThan(0);
    for (const p of n.provinces) {
      expect(provinces[p].nation).toBe(id);
      expect(seen.has(p)).toBe(false);
      seen.add(p);
    }
  });
  expect(seen.size).toBe(provinces.length);
});

test('provinces are numbered in order, with whole-km centres and outlines', () => {
  provinces.forEach((p, i) => {
    expect(p.id).toBe(i);
    expect(p.center.every(Number.isInteger)).toBe(true);
    expect(p.shape.length).toBeGreaterThan(0);
    for (const poly of p.shape) for (const ring of poly) {
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring.every(([x, y]) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0)).toBe(true);
    }
  });
});

test('links go both ways with the same length, and sea links are marked on both sides', () => {
  for (const p of provinces)
    for (const l of p.links) {
      expect(Number.isInteger(l.km) && l.km > 0).toBe(true);
      const back = provinces[l.to].links.find((b) => b.to === p.id);
      expect(back).toEqual({ to: p.id, km: l.km, ...(l.sea ? { sea: true } : {}), ...(l.track ? { track: true } : {}), ...(l.river ? { river: true } : {}) });
      expect(!(l.sea && l.track)).toBe(true);
    }
});

test('every province can be reached from every other', () => {
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length) for (const l of provinces[queue.pop()!].links) if (!seen.has(l.to)) (seen.add(l.to), queue.push(l.to));
  expect(seen.size).toBe(provinces.length);
});

test('islands need the sea: the United Kingdom reaches the continent only by sea, Germany and France by land', () => {
  const nation = (name: string) => nations.findIndex((n) => n.name === name);
  const touches = (a: number, b: number, sea: boolean) =>
    nations[a].provinces.some((p) => provinces[p].links.some((l) => provinces[l.to].nation === b && !!l.sea === sea));
  expect(touches(nation('United Kingdom'), nation('France'), true)).toBe(true);
  expect(touches(nation('United Kingdom'), nation('France'), false)).toBe(false);
  expect(touches(nation('Germany'), nation('France'), false)).toBe(true);
});

test('names are English and no two provinces share a name', () => {
  const names = ['Sweden', 'Norway', 'Finland', 'Germany', 'France', 'Russia', 'China', 'USA', 'Brazil'];
  for (const n of names) expect(nations.map((x) => x.name)).toContain(n);
  expect(new Set(provinces.map((p) => p.name)).size).toBe(provinces.length);
  expect(new Set(nations.map((n) => n.name)).size).toBe(nations.length);
  const sweden = nations.find((n) => n.name === 'Sweden')!;
  expect(sweden.provinces.map((p) => provinces[p].name).every((s) => s.includes('Sweden'))).toBe(true);
});

test('no name has å/ä/ö, " - " or parentheses', () => {
  for (const name of [...nations.map((n) => n.name), ...provinces.map((p) => p.name)]) {
    expect(name).not.toMatch(/[åäöÅÄÖ]/);
    expect(name).not.toContain(' - ');
    expect(name).not.toMatch(/[()]/);
  }
});

test('nation names are the English names the script produces, and no province name starts with a Swedish direction word', () => {
  for (const n of nations) expect(n.name).toBe(englishNationName(n.code));
  const swedish = /^(Norra|Södra|Östra|Västra|Nordöstra|Nordvästra|Sydöstra|Sydvästra|Centrala)\b/;
  for (const p of provinces) expect(p.name).not.toMatch(swedish);
  const english = /^(East|Northeast|North|Northwest|West|Southwest|South|Southeast|Central|Eastern|Northeastern|Northern|Northwestern|Western|Southwestern|Southern|Southeastern|Inner) /;
  for (const n of nations) for (const id of n.provinces) {
    const name = provinces[id].name;
    expect(name === n.name || (english.test(name) && name.includes(' ' + n.name))).toBe(true);
  }
});

test('the geometry is exactly what gen-world makes (the file with every name, track, river and sea reach removed)', () => {
  const { rivers, ...w } = data as { rivers?: unknown; nations: Record<string, unknown>[]; provinces: Record<string, unknown>[] };
  const strip = ({ name, ...rest }: Record<string, unknown>) => rest;
  const stripProvince = ({ sails, ...p }: Record<string, unknown>) => ({
    ...strip(p),
    links: (p.links as Record<string, unknown>[]).map(({ track, river, ...link }) => link),
  });
  const bare = { ...w, nations: w.nations.map(strip), provinces: w.provinces.map(stripProvince) };
  const hash = createHash('sha256').update(JSON.stringify(bare)).digest('hex');
  expect(hash).toBe('e37ae6b6d8d79215fbd005a5d0ee6af77e7b2965e02c9a0f58f49e9dc990513e');
});

test('the map is wider than tall, like a world map', () => {
  expect(WORLD.width).toBeGreaterThan(WORLD.height * 1.8);
  for (const p of provinces) expect(p.center[0] <= WORLD.width && p.center[1] <= WORLD.height).toBe(true);
});

test('each nation comes with its outline and the world with its coastline, for drawing borders', () => {
  for (const n of nations) {
    expect(n.outline.length).toBeGreaterThan(0);
    for (const poly of n.outline) expect(poly[0].length).toBeGreaterThanOrEqual(4);
  }
  expect(WORLD.land.length).toBeGreaterThan(20);
});

test('compass names point the right way: north is up on the map (smaller y)', () => {
  const at = (name: string) => provinces.find((p) => p.name === name)!.center;
  expect(at('North Chile')[1]).toBeLessThan(at('Southeast Chile')[1]);
  expect(at('Northeast Sweden')[1]).toBeLessThan(at('Southwest Sweden')[1]);
  const usa = provinces.filter((p) => p.name.endsWith('USA') || p.name.includes('USA '));
  const east = usa.filter((p) => p.name === 'East USA'), west = usa.filter((p) => p.name === 'Northwest USA');
  expect(east.length).toBeGreaterThan(0);
  expect(west.length).toBeGreaterThan(0);
  expect(east[0].center[0]).toBeGreaterThan(west[0].center[0]);
});

test('no province name repeats a direction word: "Southern South Africa", not "South South Africa"', () => {
  const direction = /^(East|West|North|South|Central|Northeast|Northwest|Southeast|Southwest)$/;
  for (const p of provinces) {
    const words = p.name.split(' ').filter((w) => direction.test(w));
    expect([p.name, new Set(words).size === words.length]).toEqual([p.name, true]);
  }
  const names = provinces.map((p) => p.name);
  for (const n of ['Northern North Korea', 'Southern South Korea', 'Inner Northwestern Central African Republic', 'Western South Africa'])
    expect(names).toContain(n);
  for (const n of ['Central Central African Republic', 'North North Korea', 'South South Africa', 'South South Korea', 'East Central African Republic', 'West South Africa'])
    expect(names).not.toContain(n);
});
