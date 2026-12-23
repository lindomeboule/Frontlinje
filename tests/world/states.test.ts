import { readFileSync } from 'node:fs';
import { createMatch } from '../../server/match';
import { findOnMap } from '../../src/game/mapSearch';
import { compactView, expandView } from '../../src/match/compact';
import { readSettings } from '../../src/match/settings';
import { createWorldGame, viewFor } from '../../src/sim';
import { fullLand, WORLD_FULL_LAND } from '../../src/sim/score';
import { isOldMap, refreshFromWorld } from '../../src/sim/worldSetup';
import { layoutOf, leadOf, playableOn, worldOf } from '../../src/world/scenarios';
import { KEPT_NEIGHBOURS, neighboursOf, seatOf } from '../../src/world/seats';
import { STATES, WORLD } from '../../src/world/world';

const l = layoutOf('states'), id = (name: string) => STATES.nations.findIndex((n) => n.name === name);
const around = (name: string) => [...neighboursOf(id(name), 'states')].map((n) => STATES.nations[n].name);

test('48 states, Mexico and Central America are there, each with the towns written down for it and its own capital', () => {
  expect(l.nations).toHaveLength(56);
  expect([id('Alaska'), id('Hawaii')]).toEqual([-1, -1]);
  expect(l.names[id('Panama')]).toBe('Panama');
  const lines = readFileSync('data/us-cities.txt', 'utf8').split(/\r?\n/).filter((x) => x && !x.startsWith('#'));
  for (const line of lines) {
    const [name, towns] = line.split(': '), n = STATES.nations[id(name)], names = towns.split('; ').map((t) => t.replace(/ -?[\d.]+ -?[\d.]+$/, ''));
    expect(n.provinces.map((p) => STATES.provinces[p].name), name).toEqual(names);
    expect([n.city, STATES.provinces[n.capital!].name]).toEqual([names[0], names[0]]);
  }
  expect(STATES.nations[id('California')].city).toBe('Sacramento');
  expect(new Set(STATES.provinces.map((p) => p.name)).size).toBe(STATES.provinces.length);
});

test('neighbours are those of the real map', () => {
  expect(around('Texas').every((n) => ['New Mexico', 'Oklahoma', 'Arkansas', 'Louisiana', 'Mexico'].includes(n))).toBe(true);
  expect(around('Kansas').sort()).toEqual(['Colorado', 'Missouri', 'Nebraska', 'Oklahoma']);
  expect(around('Mexico')).toEqual(expect.arrayContaining(['Texas', 'Guatemala']));
  expect(around('Panama')).toEqual(['Costa Rica']);
  // over land only states that touch
  for (const [a, b] of [['Texas', 'Mississippi'], ['Ohio', 'Illinois'], ['Maine', 'Vermont'], ['Nevada', 'Colorado']]) expect(STATES.nations[id(a)].provinces.some((p) => STATES.provinces[p].links.some((k) => !k.sea && STATES.provinces[k.to].nation === id(b))), `${a} ${b}`).toBe(false);
});

test('every state a person can lead has two neighbours; the smallest are the computer’s', () => {
  const playable = l.nations.filter((n) => playableOn(n, 'states'));
  expect(playable.length).toBeGreaterThan(40);
  for (const n of playable) expect(neighboursOf(n, 'states').size, l.names[n]).toBeGreaterThanOrEqual(KEPT_NEIGHBOURS);
  for (const s of ['Rhode Island', 'Delaware', 'Connecticut', 'Belize', 'Panama']) expect(seatOf(id(s), new Set(), 'states')).toBe('computer');
  expect(leadOf('states')).toBe(id('Texas'));
});

test('it is a map for war on land: every country is reached on foot, and there is nowhere to sail', () => {
  expect(STATES.provinces.some((p) => p.sails)).toBe(false);
  const seen = new Set([0]), queue = [0];
  while (queue.length) for (const k of STATES.provinces[queue.pop()!].links) if (!k.sea && !seen.has(k.to)) seen.add(k.to), queue.push(k.to);
  const reached = new Set([...seen].map((p) => STATES.provinces[p].nation));
  expect(l.nations.filter((n) => !reached.has(n)).map((n) => l.names[n])).toEqual([]);
  // the few ferries are inside a state or between the smallest
  expect(STATES.provinces.reduce((s, p) => s + p.links.filter((k) => k.sea).length, 0) / 2).toBeLessThanOrEqual(4);
});

test('a match on it is made, sent and found again as it was', () => {
  const s = readSettings({ map: 'states', pace: '4x', open: true });
  if (!s.ok) throw new Error(s.reason);
  const r = createMatch('Union', 'Ann', id('Ohio'), 1, 0, s.settings);
  if (!r.ok) throw new Error(r.reason);
  const g = r.match.state, v = viewFor(g, id('Ohio')), base = createWorldGame(worldOf('states'), { seed: 9, human: null, map: 'states' }).provinces;
  expect(r.match.settings.maxPlayers).toBe(24);
  expect(expandView(JSON.parse(JSON.stringify(compactView(v))), base)).toEqual(JSON.parse(JSON.stringify(v)));
  expect(isOldMap(g)).toBe(false);
  const before = structuredClone(g);
  refreshFromWorld(g);
  expect(g).toEqual(before);
  expect(isOldMap({ ...g, map: undefined })).toBe(true); // it is not the world
});

test('states, capitals and towns are found by name, and the land outside is not', () => {
  // each has its own flag: the states' come after all others on the sheet, the countries have those they have in the world
  expect(l.flags[id('Mexico')]).toBe(WORLD.nations.findIndex((n) => n.name === 'Mexico'));
  expect(l.flags[id('Georgia')]).toBeGreaterThan(WORLD.nations.length);
  expect(new Set(l.nations.map((n) => l.flags[n])).size).toBe(56);
  const v = viewFor(createWorldGame(STATES, { seed: 1, human: id('Ohio'), map: 'states' }), id('Ohio'));
  expect(findOnMap(v, 'texas')[0]).toMatchObject({ kind: 'country', nation: id('Texas') });
  expect(findOnMap(v, 'austin')[0]).toMatchObject({ name: 'Austin', nation: id('Texas') });
  expect(findOnMap(v, 'canada')).toEqual([]);
  expect(fullLand(WORLD.provinces.length)).toBe(WORLD_FULL_LAND); // the yardstick of points on every map
  expect(WORLD.nations.length).toBeGreaterThan(100); // the world itself is as it was
});
