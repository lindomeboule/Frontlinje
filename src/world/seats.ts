// Which countries a person can take in a match. Two neighbours of every player are kept for the computer, so that
// whoever is quick has land to take from the first day.
import { layoutOf, playableOn, type MapId } from './scenarios';
import { WORLD } from './world';

/** neighbours of each player that stay the computer's */
export const KEPT_NEIGHBOURS = 2;

/** the countries each country has a road or a crossing to at the start, map by map */
const NEXT = new Map<MapId, ReadonlySet<number>[]>();
function nextOn(map: MapId): ReadonlySet<number>[] {
  let next = NEXT.get(map);
  if (!next) {
    const { owners } = layoutOf(map), sets = WORLD.nations.map(() => new Set<number>());
    for (const p of WORLD.provinces)
      for (const l of p.links) {
        const a = owners[p.id], b = owners[l.to];
        if (a >= 0 && b >= 0 && a !== b) sets[a].add(b);
      }
    NEXT.set(map, (next = sets));
  }
  return next;
}
export const neighboursOf = (nation: number, map: MapId = 'world'): ReadonlySet<number> => nextOn(map)[nation] ?? new Set();

export type Seat = 'free' | 'taken' | 'computer' | 'kept';

/** How a country stands to someone who wants it, when `taken` have a player: `kept` would leave a player, or this one, with too few computer neighbours. */
export function seatOf(nation: number, taken: ReadonlySet<number>, map: MapId = 'world'): Seat {
  if (taken.has(nation)) return 'taken';
  if (!playableOn(nation, map)) return 'computer';
  const left = (n: number): number => {
    let k = 0;
    for (const o of neighboursOf(n, map)) if (o !== nation && !taken.has(o)) k++;
    return k;
  };
  if (left(nation) < KEPT_NEIGHBOURS) return 'kept';
  for (const o of neighboursOf(nation, map)) if (taken.has(o) && left(o) < KEPT_NEIGHBOURS) return 'kept';
  return 'free';
}
