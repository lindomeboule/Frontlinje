// The sea: how far a fleet is from another, where an army at sea is, who fights whom there. Pure and integer.
// An army is "at sea" while it marches a `'sail'` step, or a link marked `sea`; a fleet in port is an ordinary standing army.
import { SEA_FIGHT_KM, SHIP_CAPACITY } from './balance';
import { routeAt, stepM } from './movement';
import { areAtWar } from './relations';
import { landUnits, shipCount, type Army, type GameState } from './types';

type Pt = [number, number];

/** Distance in whole kilometres between two centres by sea, at least 1. */
export function sailKm(a: Pt, b: Pt): number {
  return Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1])));
}

/** True when the army has at least one ship and enough of them to carry all its land units. */
export function canCarry(army: Pick<Army, 'hp'>): boolean {
  const ships = shipCount(army);
  return ships >= 1 && ships * SHIP_CAPACITY >= landUnits(army);
}

/** True when the army is marching and the step it is on is a sailing or a sea crossing. */
export function atSea(state: GameState, army: Army): boolean {
  if (army.path.length === 0) return false;
  if (routeAt(army, 0) === 'sail') return true;
  const edge = state.provinces[army.at].neighbors.find((e) => e.to === army.path[0]);
  return edge?.sea === true;
}

/** Where the army is, in whole km: the centre of its province, or along the straight line to the next at the share of the step covered. */
export function armyPosition(state: GameState, army: Army): Pt {
  const from = state.provinces[army.at].center;
  if (army.path.length === 0) return [from[0], from[1]];
  const to = state.provinces[army.path[0]].center;
  const length = stepM(state, army, army.at, army.path[0], routeAt(army, 0));
  if (length <= 0) return [from[0], from[1]];
  const done = Math.min(length, Math.max(0, army.progressM));
  return [from[0] + Math.round(((to[0] - from[0]) * done) / length), from[1] + Math.round(((to[1] - from[1]) * done) / length)];
}

/** True when the two points are no farther apart than `km`. */
export function within(a: Pt, b: Pt, km: number): boolean {
  const dx = a[0] - b[0], dy = a[1] - b[1];
  return dx * dx + dy * dy <= km * km;
}

/**
 * The fights at sea. Every army at sea is linked to every army at sea of a nation it is at war with that is within SEA_FIGHT_KM;
 * each connected group is one battle. Adds every army at sea to `taken`, so the caller keeps them out of its road groups.
 * Armies go by id and groups by their lowest id; the battle's province is the lowest-id army's `at`.
 */
export function seaBattles(state: GameState, taken: Set<Army>): { province: number; armies: Army[] }[] {
  const fleet = state.armies.filter((a) => atSea(state, a)).sort((x, y) => x.id - y.id);
  for (const a of fleet) taken.add(a);
  const pos = fleet.map((a) => armyPosition(state, a));
  const group = fleet.map((_, i) => i); // union-find, the lowest index is the root
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  const linked = new Array<boolean>(fleet.length).fill(false);
  for (let i = 0; i < fleet.length; i++)
    for (let j = i + 1; j < fleet.length; j++) {
      if (!areAtWar(state, fleet[i].owner, fleet[j].owner) || !within(pos[i], pos[j], SEA_FIGHT_KM)) continue;
      linked[i] = linked[j] = true;
      const [a, b] = [root(i), root(j)];
      if (a !== b) group[Math.max(a, b)] = Math.min(a, b);
    }
  const groups = new Map<number, Army[]>();
  for (let i = 0; i < fleet.length; i++) {
    if (!linked[i]) continue;
    const r = root(i);
    const list = groups.get(r);
    if (list) list.push(fleet[i]);
    else groups.set(r, [fleet[i]]);
  }
  return [...groups.keys()].sort((x, y) => x - y).map((r) => ({ province: groups.get(r)![0].at, armies: groups.get(r)! }));
}
