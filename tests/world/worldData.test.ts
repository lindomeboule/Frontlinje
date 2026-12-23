import { createHash } from 'node:crypto';
import { WORLD } from '../../src/world/world';
import data from '../../src/world/worldData.json';
import { englishNationName } from '../../scripts/world-names.mjs';

const { nations, provinces } = WORLD;

test('the world has 187 nations of six, eight, ten or twelve provinces', () => {
  expect(nations.length).toBe(187);
  expect(provinces.length).toBe(1576);
  for (const n of nations) expect([n.name, [6, 8, 10, 12].includes(n.provinces.length)]).toEqual([n.name, true]);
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
});

test('the geometry is exactly what gen-world, thin-roads and add-roads make (the file with every name, track, river and sea reach removed)', () => {
  const { rivers, ...w } = data as { rivers?: unknown; nations: Record<string, unknown>[]; provinces: Record<string, unknown>[] };
  const strip = ({ name, capital, city, ...rest }: Record<string, unknown>) => rest;
  const stripProvince = ({ sails, ...p }: Record<string, unknown>) => ({
    ...strip(p),
    links: (p.links as Record<string, unknown>[]).map(({ track, river, ...link }) => link),
  });
  const bare = { ...w, nations: w.nations.map(strip), provinces: w.provinces.map(stripProvince) };
  const hash = createHash('sha256').update(JSON.stringify(bare)).digest('hex');
  expect(hash).toBe('87b16e5d8f6ee83033be2f68c126a8610175261c9f93480f649115e79bd6a12c');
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

test('names lie where the places are: north is up on the map (smaller y), east is to the right', () => {
  const at = (name: string) => provinces.find((p) => p.name === name)!.center;
  expect(at('Tarapaca')[1]).toBeLessThan(at('Magallanes')[1]);
  expect(at('Norrbotten')[1]).toBeLessThan(at('Gotaland')[1]);
  expect(at('Great Lakes')[0]).toBeGreaterThan(at('California')[0]);
  expect(at('Charente')[0]).toBeLessThan(at('Lorraine')[0]);
});
