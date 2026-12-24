import { deserialize, serialize } from '../../src/app/save';
import { applyOrder, createWorldGame, dailyYield, noUnits, recruitSteps, scoreNation, step, STEPS_PER_DAY, viewFor, type GameState, type PlaceKind } from '../../src/sim';
import { MATCH_RULES, UNIT_HP } from '../../src/sim/balance';
import { RANK_XP } from '../../src/sim/veterans';
import { fightRound } from '../../src/sim/combat';
import { countSeats, PLACE_KINDS, SEAT_MOST, SEAT_POINTS } from '../../src/sim/places';
import { fleetSpeed, portSpeed } from '../../src/sim/sea';
import { MAPS, playableOn, worldOf, type MapId } from '../../src/world/scenarios';
import { tiny } from './helpers';

const game = (map: MapId, seed = 4) => createWorldGame(worldOf(map), { seed, human: null, map, rules: MATCH_RULES });

test.each(MAPS.map((m) => m.id))('%s: one special place in every country, none of the two best where a player can sit', (map) => {
  const g = game(map), kinds = new Map<PlaceKind, number>();
  for (const n of g.nations) {
    const its = g.provinces.filter((p) => p.owner === n.id && p.place);
    expect(its.length).toBe(n.alive ? 1 : 0);
    for (const p of its) {
      kinds.set(p.place!, (kinds.get(p.place!) ?? 0) + 1);
      if (g.provinces.filter((q) => q.owner === n.id).length > 1) expect(p.id).not.toBe(n.capital);
      if (p.place === 'port') expect(p.terrain === 'coast' && p.sails!.length > 0).toBe(true);
      if (playableOn(n.id, map)) expect(['seat', 'warriors']).not.toContain(p.place);
    }
  }
  expect(deserialize(serialize(g))).toEqual(g);
  expect(game(map).provinces.map((p) => p.place)).toEqual(g.provinces.map((p) => p.place));
  if (map === 'world') for (const k of PLACE_KINDS) expect(kinds.get(k) ?? 0, k).toBeGreaterThan(5);
});

test('a game under older rules has none', () => {
  const g = createWorldGame(worldOf('asia'), { seed: 4, human: null, map: 'asia', rules: { ...MATCH_RULES, places: undefined } });
  expect(g.provinces.some((p) => p.place)).toBe(false);
});

test('a rich find doubles the goods and not the money', () => {
  const p = { buildings: [], morale: 80 }, [goods, money] = dailyYield(p), rich = dailyYield({ ...p, place: 'riches' });
  expect(rich).toEqual([goods * 2, money]);
});

test('a great port builds ships in half the time and sends its own faster', () => {
  const p = { buildings: ['harbour' as const, 'barracks' as const] };
  expect(recruitSteps({ ...p, place: 'port' }, 'ship') * 2).toBe(recruitSteps(p, 'ship'));
  expect(recruitSteps({ ...p, place: 'port' }, 'infantry')).toBe(recruitSteps(p, 'infantry'));
  const fleet = { ...noUnits(), ship: 1 };
  expect(fleetSpeed(fleet, undefined, portSpeed({ place: 'port', owner: 1 }, 1))).toBe(Math.floor(fleetSpeed(fleet) * 1.25));
  expect(portSpeed({ place: 'port', owner: 2 }, 1)).toBe(100);
});

function battle(place?: PlaceKind): GameState {
  const g = tiny();
  g.relations = ['war'];
  g.provinces[0].terrain = 'plain';
  if (place) g.provinces[0].place = place;
  const army = (id: number, owner: number) => ({ id, owner, hp: { ...noUnits(), infantry: 400 }, at: 0, path: [], progressM: 0, inBattle: true });
  g.armies = [army(1, 0), army(2, 1)];
  fightRound(g, { province: 0, inProvince: true, armies: [...g.armies] });
  return g;
}
test('a stronghold spares its owner 30% of the damage, and nobody else', () => {
  const lost = (g: GameState, i: number) => 400 - g.armies[i].hp.infantry, a = battle(), b = battle('stronghold');
  expect(lost(b, 0)).toBeLessThanOrEqual(Math.ceil(lost(a, 0) * 0.7));
  expect(lost(b, 0)).toBeGreaterThanOrEqual(Math.floor(lost(a, 0) * 0.7));
  expect(lost(b, 1)).toBe(lost(a, 1));
});

test('troops of a land of warriors have a star, its ships have none', () => {
  const g = tiny(), p = g.provinces[0];
  g.armies = [];
  g.relations = ['peace'];
  p.place = 'warriors';
  p.recruiting = { unit: 'infantry', done: g.tick + 1 };
  step(g);
  expect(g.armies[0].xp).toEqual({ infantry: RANK_XP[0] });
  g.armies = [];
  p.recruiting = { unit: 'ship', done: g.tick + 1 };
  step(g);
  expect(g.armies[0].hp.ship).toBe(UNIT_HP.ship);
  expect(g.armies[0].xp).toBeUndefined();
});

test('a seat of power gives points day by day, up to a limit, and they are kept when it is lost', () => {
  const g = game('europe1914'), seat = g.provinces.find((p) => p.place === 'seat')!, n = seat.owner, other = g.nations.find((x) => x.alive && x.id !== n)!.id;
  const before = scoreNation(g, n).total;
  for (let i = 0; i < STEPS_PER_DAY; i++) step(g);
  expect(g.nations[n].seats).toBe(SEAT_POINTS);
  expect(scoreNation({ ...g, nations: g.nations }, n).seats).toBe(SEAT_POINTS);
  expect(before).toBeGreaterThan(0);
  seat.owner = other;
  countSeats(g);
  expect(g.nations[n].seats).toBe(SEAT_POINTS);
  expect(g.nations[other].seats).toBeGreaterThanOrEqual(SEAT_POINTS);
  for (let i = 0; i < SEAT_MOST; i++) countSeats(g);
  expect(g.nations[other].seats).toBe(SEAT_MOST);
  expect(viewFor(g, n).provinces[seat.id].place).toBe('seat');
  expect(applyOrder(g, { type: 'autoFood', nation: n, on: true }).ok).toBe(true);
});

test('a game with points from a seat of power can be saved', () => {
  const g = game('russia1918');
  for (let i = 0; i < STEPS_PER_DAY; i++) step(g);
  expect(g.scores.some((s) => s.seats === SEAT_POINTS)).toBe(true);
  expect(deserialize(serialize(g))).toEqual(g);
});
