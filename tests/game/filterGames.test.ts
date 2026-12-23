import { filterGames, isFiltered, mapOptions, NO_FILTER, speedOptions } from '../../src/game/lobby/filterGames';
import { PACES, type OpenMatch } from '../../src/match/settings';

const game = (code: string, map: OpenMatch['map'], dayMs: number, name = code): OpenMatch => ({ code, name, map, dayMs, status: 'waiting', players: 1, maxPlayers: 10, day: 0, joinable: true });
const GAMES = [game('AA', 'world', PACES['4x'], 'Friday'), game('BB', 'world', PACES['8x']), game('CC', 'asia', PACES['8x']), game('DD', 'asia', 3600_000)];
const codes = (f: Partial<typeof NO_FILTER>) => filterGames(GAMES, { ...NO_FILTER, ...f }).map((m) => m.code);

test('map, speed and name narrow the list together', () => {
  expect(codes({})).toEqual(['AA', 'BB', 'CC', 'DD']);
  expect(codes({ map: 'asia' })).toEqual(['CC', 'DD']);
  expect(codes({ dayMs: PACES['8x'] })).toEqual(['BB', 'CC']);
  expect(codes({ map: 'world', dayMs: PACES['8x'] })).toEqual(['BB']);
  expect(codes({ map: 'world', query: ' fri ' })).toEqual(['AA']);
  expect(codes({ map: 'asia', query: 'fri' })).toEqual([]);
  expect(isFiltered({ ...NO_FILTER, query: '  ' })).toBe(false);
  expect(isFiltered({ ...NO_FILTER, map: 'asia' })).toBe(true);
});

test('one chooses among what there is, and sees how many games each choice gives', () => {
  expect(mapOptions(GAMES, NO_FILTER).map((o) => [o.name, o.count])).toEqual([['Asia', 2], ['The World', 2]]);
  expect(mapOptions(GAMES, { ...NO_FILTER, dayMs: PACES['4x'] }).map((o) => o.count)).toEqual([0, 1]);
  expect(speedOptions(GAMES, NO_FILTER).map((o) => o.name.replace('\u00a0', ' '))).toEqual(['4×', '8×', 'A day is 1 h']);
});

test('a choice stays in the list when its last game has gone', () => {
  const f = { ...NO_FILTER, map: 'america' as const, dayMs: PACES['1x'] };
  expect(mapOptions(GAMES, f).find((o) => o.value === 'america')).toMatchObject({ count: 0 });
  expect(speedOptions(GAMES, f)[0]).toMatchObject({ name: '1×', count: 0 });
});
