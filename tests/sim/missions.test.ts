import { deserialize, serialize } from '../../src/app/save';
import { createWorldGame, SOLO_RULES, SOLO_WIN, step, STEPS_PER_DAY, viewFor, type GameState } from '../../src/sim';
import { MISSION_POINTS } from '../../src/sim/balance';
import { giveMission, missionDone } from '../../src/sim/missions';
import { worldOf, type MapId } from '../../src/world/scenarios';

const game = (map: MapId = 'world', human = 0, seed = 1): GameState => createWorldGame(worldOf(map), { seed, human, rules: SOLO_RULES, map });
/** the nation reaches the end of the day, with nobody else moving */
const endDay = (g: GameState) => { do step(g); while (g.tick % STEPS_PER_DAY !== 0); };

test('every player gets a mission that is still to be done, on every map', () => {
  const kinds = new Set<string>();
  for (const map of ['world', 'asia', 'america', 'europe1914', 'russia1918', 'europe1939', 'states'] as MapId[]) {
    const g = createWorldGame(worldOf(map), { seed: 7, human: null, rules: SOLO_RULES, map });
    for (const n of g.nations) {
      if (!n.alive) continue;
      giveMission(g, n.id);
      expect(n.mission, `${map} ${n.name}`).toBeDefined();
      expect(missionDone(g, n.id, n.mission!)).toBe(false);
      kinds.add(n.mission!.kind);
    }
  }
  expect([...kinds].sort()).toEqual(['army', 'build', 'capital', 'land', 'region']);
});

test('only its owner sees it', () => {
  const g = game();
  expect(viewFor(g, 0).mission).toMatchObject({ done: false });
  for (const quick of [true, false]) expect(JSON.stringify(viewFor(g, 1, quick))).not.toContain('"mission":{');
});

test('a mission is drawn once, and not in games played without them', () => {
  const g = game(), first = g.nations[0].mission;
  giveMission(g, 0);
  expect(g.nations[0].mission).toBe(first);
  const { cards: _, ...rules } = SOLO_RULES;
  expect(createWorldGame(worldOf('world'), { seed: 1, human: 0, rules }).nations[0].mission).toBeUndefined();
});

test('doing it gives points once and for good, and is told to all', () => {
  const g = game();
  g.nations[0].mission = { kind: 'land', count: 10 };
  const own = g.provinces.filter((p) => p.owner === 0).length;
  for (const p of g.provinces.filter((q) => q.owner !== 0).slice(0, 10 - own)) p.owner = 0;
  endDay(g);
  expect(g.scores[0].mission).toBe(MISSION_POINTS);
  expect(viewFor(g, 5).events.filter((e) => e.type === 'mission')).toHaveLength(1);
  // the land is lost again: the points stay, and it is not told twice
  g.provinces.filter((p) => p.owner === 0).slice(3).forEach((p) => (p.owner = 1));
  endDay(g);
  expect(g.scores[0].mission).toBe(MISSION_POINTS);
  expect(g.events.filter((e) => e.type === 'mission')).toHaveLength(1);
  expect(MISSION_POINTS).toBeLessThan(SOLO_WIN / 5);
});

test('a game with a mission, its points and the event of the day can be saved', () => {
  const g = game();
  g.nations[0].mission = { kind: 'army', count: 1 };
  endDay(g);
  const back = deserialize(serialize(g));
  expect(back.nations[0]).toMatchObject({ mission: { kind: 'army', count: 1 }, missionDone: g.tick });
  expect(back.today).toEqual(g.today);
  expect(() => deserialize(serialize({ ...g, nations: g.nations.map((n, i) => (i ? n : { ...n, mission: { kind: 'win' } as never })) }))).toThrow();
});
