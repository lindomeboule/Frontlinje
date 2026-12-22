// The sea: how far a fleet is from another, where an army at sea is, who fights whom there. Pure and integer.
// An army is "at sea" while it marches a `'sail'` step, or a link marked `sea`; a fleet in port is an ordinary standing army.
import { buildSteps, levelOf, setLevel, workSteps } from './buildings';
import {
  ATTACK_PER_UNIT, BOMBARD_BUILDING_CHANCE, BOMBARD_KM, BOMBARD_MORALE, DAMAGE_ROLL_MAX, DAMAGE_ROLL_MIN, SEA_FIGHT_KM,
  SHIP_CAPACITY, STEPS_PER_HOUR,
} from './balance';
import { MSG } from './messages';
import { pushEvent, routeAt, stepM } from './movement';
import { areAtWar } from './relations';
import { randInt } from './rng';
import { landUnits, shipCount, UNIT_TYPES, type Army, type GameState, type ProvinceId } from './types';

type Pt = [number, number];

/** Distance in whole kilometres between two centres by sea, at least 1. */
export function sailKm(a: Pt, b: Pt): number {
  const dx = a[0] - b[0], dy = a[1] - b[1];
  return Math.max(1, Math.round(Math.sqrt(dx * dx + dy * dy))); // no Math.hypot: its last digit differs between engines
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

/** The coasts a fleet can shell or reach from where it is: its port and that port's `sails`; at sea, those of both ends of the step; else none. */
export function seaReach(state: GameState, army: Army): Set<ProvinceId> {
  const reach = new Set<ProvinceId>();
  const add = (id: ProvinceId) => {
    const p = state.provinces[id];
    if (p?.terrain !== 'coast') return;
    reach.add(id);
    for (const s of p.sails ?? []) reach.add(s);
  };
  if (army.path.length === 0) add(army.at);
  else if (atSea(state, army)) {
    add(army.at);
    add(army.path[0]);
  }
  return reach;
}

/** Why the army cannot shell `target`, or null when it can. */
export function bombardReason(state: GameState, army: Army, target: ProvinceId): string | null {
  if (shipCount(army) === 0) return MSG.noShips;
  const province = state.provinces[target];
  if (!province || province.terrain !== 'coast' || !areAtWar(state, army.owner, province.owner)) return MSG.cantBombard;
  if (!seaReach(state, army).has(target) || !within(province.center, armyPosition(state, army), BOMBARD_KM)) return MSG.cantBombard;
  return null;
}

/** Once per game hour every fleet with a bombard order shells its coast: the armies standing there, the province's morale, perhaps a building. Never changes the owner. */
export function resolveBombard(state: GameState): void {
  if (state.tick % STEPS_PER_HOUR !== 0) return;
  for (const army of [...state.armies].sort((x, y) => x.id - y.id)) {
    if (army.bombard === undefined || !state.armies.includes(army)) continue; // destroyed earlier this hour
    if (bombardReason(state, army, army.bombard) !== null) {
      delete army.bombard;
      continue;
    }
    const province = state.provinces[army.bombard];
    let damage = Math.floor((shipCount(army) * ATTACK_PER_UNIT.artillery * randInt(state, DAMAGE_ROLL_MIN, DAMAGE_ROLL_MAX)) / 100);
    if (province.buildings.includes('fortress')) damage = Math.floor(damage / 2);
    const targets = state.armies
      .filter((a) => a.path.length === 0 && a.at === province.id && areAtWar(state, army.owner, a.owner))
      .sort((x, y) => x.id - y.id);
    for (const t of targets) {
      for (const u of UNIT_TYPES) {
        const hit = Math.min(damage, t.hp[u]);
        t.hp[u] -= hit;
        damage -= hit;
      }
      if (UNIT_TYPES.some((u) => t.hp[u] > 0)) continue;
      state.armies.splice(state.armies.indexOf(t), 1);
      pushEvent(state, { tick: state.tick, type: 'armyDestroyed', nation: t.owner, province: t.at });
    }
    province.morale = Math.max(0, province.morale - BOMBARD_MORALE);
    if (randInt(state, 1, 100) > BOMBARD_BUILDING_CHANCE) continue;
    // a hit sets the work back, but never past the time it takes to build it new
    if (province.construction) {
      const c = province.construction;
      const steps = workSteps(province, c.building);
      c.done = Math.min(c.done + Math.floor(steps / 2), state.tick + steps);
    } else if (province.buildings.length > 0) {
      // an upgraded building loses its last level, any other is lost; the same work brings it back
      const building = province.buildings[randInt(state, 0, province.buildings.length - 1)], level = levelOf(province, building);
      if (level > 1) setLevel(province, building, level - 1);
      else province.buildings = province.buildings.filter((b) => b !== building);
      province.construction = { building, done: state.tick + Math.floor(buildSteps(building, level) / 2) };
    }
  }
}
