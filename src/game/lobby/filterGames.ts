// Narrowing the list of open games: by name or code, by map and by speed.
import { dayLength, speedOf, type OpenMatch } from '../../match/settings';
import { mapInfo, type MapId } from '../../world/scenarios';

export interface GameFilter { query: string; map: MapId | null; dayMs: number | null }
export const NO_FILTER: GameFilter = { query: '', map: null, dayMs: null };
export const isFiltered = (f: GameFilter): boolean => f.query.trim() !== '' || f.map !== null || f.dayMs !== null;

const fits = (m: OpenMatch, f: GameFilter): boolean => {
  const q = f.query.trim().toLowerCase();
  return (!q || m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q)) && (f.map === null || m.map === f.map) && (f.dayMs === null || m.dayMs === f.dayMs);
};
export const filterGames = (games: readonly OpenMatch[], f: GameFilter): OpenMatch[] => games.filter((m) => fits(m, f));

export interface Option<T> { value: T; name: string; count: number }
/** the values there are games with, and the one chosen; each with how many games it would show together with the rest of the filter */
function options<T>(games: readonly OpenMatch[], chosen: T | null, of: (m: OpenMatch) => T, count: (v: T) => number, name: (v: T) => string, order: (a: T, b: T) => number): Option<T>[] {
  const values = new Set(games.map(of));
  if (chosen !== null) values.add(chosen); // its last game may just have gone
  return [...values].sort(order).map((value) => ({ value, name: name(value), count: count(value) }));
}
export const mapOptions = (games: readonly OpenMatch[], f: GameFilter): Option<MapId>[] =>
  options<MapId>(games, f.map, (m) => m.map, (map) => filterGames(games, { ...f, map }).length, (map) => mapInfo(map).name, (a, b) => mapInfo(a).name.localeCompare(mapInfo(b).name, 'en'));
/** the slowest first, like where a game is created */
export const speedOptions = (games: readonly OpenMatch[], f: GameFilter): Option<number>[] =>
  options<number>(games, f.dayMs, (m) => m.dayMs, (dayMs) => filterGames(games, { ...f, dayMs }).length, (dayMs) => speedOf(dayMs) ?? `A day is ${dayLength(dayMs)}`, (a, b) => b - a);
