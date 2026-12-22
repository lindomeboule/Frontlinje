// Which countries a person can take in a match. Two neighbours of every player are kept for the computer, so that
// whoever is quick has land to take from the first day.
import { isPlayable, WORLD } from './world';

/** neighbours of each player that stay the computer's */
export const KEPT_NEIGHBOURS = 2;

/** the countries each country has a road or a crossing to */
const NEXT: ReadonlySet<number>[] = WORLD.nations.map((n, id) => new Set(n.provinces.flatMap((p) => WORLD.provinces[p].links.map((l) => WORLD.provinces[l.to].nation)).filter((o) => o !== id)));
export const neighboursOf = (nation: number): ReadonlySet<number> => NEXT[nation] ?? new Set();

export type Seat = 'free' | 'taken' | 'computer' | 'kept';

/** How a country stands to someone who wants it, when `taken` have a player: `kept` would leave a player, or this one, with too few computer neighbours. */
export function seatOf(nation: number, taken: ReadonlySet<number>): Seat {
  if (taken.has(nation)) return 'taken';
  if (!isPlayable(nation)) return 'computer';
  const left = (n: number): number => {
    let k = 0;
    for (const o of neighboursOf(n)) if (o !== nation && !taken.has(o)) k++;
    return k;
  };
  if (left(nation) < KEPT_NEIGHBOURS) return 'kept';
  for (const o of neighboursOf(nation)) if (taken.has(o) && left(o) < KEPT_NEIGHBOURS) return 'kept';
  return 'free';
}
