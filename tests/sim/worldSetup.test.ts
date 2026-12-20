import { CONQUEST_RULES } from '../../src/sim/balance';
import { createWorldGame } from '../../src/sim/worldSetup';
import { WORLD } from '../../src/world/world';

const sweden = WORLD.nations.findIndex((n) => n.name === 'Sverige');
const game = createWorldGame(WORLD, { seed: 42, human: sweden });

test('every country of the world is a nation, owning exactly its own provinces', () => {
  expect(game.nations.length).toBe(WORLD.nations.length);
  expect(game.nations.map((n) => n.name)).toEqual(WORLD.nations.map((n) => n.name));
  expect(game.provinces.length).toBe(WORLD.provinces.length);
  for (const p of game.provinces) expect(p.owner).toBe(WORLD.provinces[p.id].nation);
  expect(game.width).toBe(WORLD.width);
  expect(game.relations.length).toBe((game.nations.length * (game.nations.length - 1)) / 2);
});

test('only the chosen country is played by a person', () => {
  expect(game.nations.filter((n) => n.isHuman).map((n) => n.id)).toEqual([sweden]);
  expect(createWorldGame(WORLD, { seed: 1, human: null }).nations.some((n) => n.isHuman)).toBe(false);
});

test('each nation starts with a capital of its own, a barracks there, food and an army', () => {
  for (const n of game.nations) {
    expect(game.provinces[n.capital].owner).toBe(n.id);
    expect(game.provinces[n.capital].buildings).toContain('barracks');
    expect(game.provinces.some((p) => p.owner === n.id && p.resource === 'food')).toBe(true);
    expect(game.armies.filter((a) => a.owner === n.id && a.at === n.capital)).toHaveLength(1);
  }
});

test('roads follow the world links; crossing the sea takes twice as long', () => {
  for (const wp of WORLD.provinces)
    for (const l of wp.links) {
      const road = game.provinces[wp.id].neighbors.find((e) => e.to === l.to);
      expect(road?.km).toBe(l.sea ? l.km * 2 : l.km);
    }
});

test('provinces on the sea are coast; a landlocked country has no coast', () => {
  const coast = (name: string) => game.provinces.filter((p) => p.owner === WORLD.nations.findIndex((n) => n.name === name)).map((p) => p.terrain);
  expect(coast('Schweiz')).not.toContain('coast');
  expect(coast('Island').every((t) => t === 'coast')).toBe(true);
  for (const wp of WORLD.provinces) if (wp.links.some((l) => l.sea)) expect(game.provinces[wp.id].terrain).toBe('coast');
});

test('provinces have a drawable outline and integer centres', () => {
  for (const p of game.provinces) {
    expect(p.polygon.length).toBeGreaterThanOrEqual(3);
    expect(p.center.every(Number.isInteger)).toBe(true);
  }
});

test('the same seed gives the same game; another seed other terrain', () => {
  expect(JSON.stringify(createWorldGame(WORLD, { seed: 42, human: sweden }))).toBe(JSON.stringify(game));
  const other = createWorldGame(WORLD, { seed: 43, human: sweden });
  expect(other.provinces.map((p) => p.resource)).not.toEqual(game.provinces.map((p) => p.resource));
});

test('defaults to conquest rules', () => {
  const g = createWorldGame(WORLD, { seed: 1, human: 0 });
  expect(g.rules).toEqual(CONQUEST_RULES);
  expect(g.scores).toEqual([]);
  expect(g.version).toBe(6);
});
