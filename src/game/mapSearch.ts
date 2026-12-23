// Finding a country or a town on the map by its name. Only what the map itself shows can be found.
import type { NationId, NationView, ProvinceId } from '../sim';
import { cityOf } from './glmap/layout';
import { worldOf } from '../world/scenarios';

export interface Found {
  kind: 'country' | 'town';
  name: string;
  /** the country, or the one that holds the town */
  nation: NationId;
  /** the town, or the one to show for a country: its capital while it holds it */
  province: ProvinceId;
}
/** where the map is asked to go; `n` goes up with every ask, so the same place can be asked for again */
export interface MapPlace { province: ProvinceId; country: boolean; n: number }

export const MOST_FOUND = 8;

/** "São Tomé" and "sao tome" are the same to someone who searches */
const PLAIN = new Map<string, string>();
export const plain = (s: string): string => {
  let p = PLAIN.get(s);
  if (p === undefined) PLAIN.set(s, (p = simplify(s)));
  return p;
};
const simplify = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** "USA" for "United States of America" */
const initials = (s: string): string => (s.match(/\b\p{Lu}/gu) ?? []).join('').toLowerCase();

/** how well a name answers: 0 the name itself, 1 its beginning or its initials, 2 the beginning of a word in it, 3 somewhere in it, null not at all */
function rank(name: string, q: string): number | null {
  const n = plain(name); // names are few and asked for again at every letter, so they are remembered
  if (n === q) return 0;
  if (n.startsWith(q) || (q.length > 1 && initials(name) === q)) return 1;
  if (n.includes(` ${q}`)) return 2;
  return n.includes(q) ? 3 : null;
}

export function findOnMap(view: Pick<NationView, 'nations' | 'provinces' | 'map'>, query: string): Found[] {
  const q = simplify(query);
  if (!q) return [];
  const hits: { at: number; found: Found }[] = [];
  const first = new Map<NationId, ProvinceId>(), world = worldOf(view.map);
  for (const p of view.provinces) if (!first.has(p.owner)) first.set(p.owner, p.id);
  for (const n of view.nations) {
    const some = first.get(n.id), at = rank(n.name, q);
    if (at === null || some === undefined || !n.alive) continue;
    hits.push({ at, found: { kind: 'country', name: n.name, nation: n.id, province: view.provinces[n.capital]?.owner === n.id ? n.capital : some } });
  }
  for (const p of view.provinces) {
    // land outside the map being played belongs to nobody alive
    if (!view.nations[p.owner]?.alive) continue;
    // a capital goes by the name of its city on the map, and by the name of its province in the panels
    const city = cityOf(world, p.id), byCity = city === undefined ? null : rank(city, q), byName = rank(p.name, q);
    const at = byCity !== null && (byName === null || byCity <= byName) ? byCity : byName;
    if (at !== null) hits.push({ at: at + 0.5, found: { kind: 'town', name: at === byCity ? city! : p.name, nation: p.owner, province: p.id } });
  }
  return hits.sort((a, b) => a.at - b.at || a.found.name.localeCompare(b.found.name, 'en')).slice(0, MOST_FOUND).map((h) => h.found);
}
