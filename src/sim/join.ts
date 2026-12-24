// Armies of one country that stand in one place become one army, by the player's order or by themselves.
import { heroFollows } from './heroes';
import { onPatrol } from './sea';
import { landUnits, UNIT_TYPES, WARSHIPS, type Army, type GameState } from './types';
import { takeIn } from './veterans';

const sizeOf = (a: Army): number => UNIT_TYPES.reduce((n, t) => n + a.hp[t], 0);
const heroIn = (state: GameState, a: Army): boolean => state.nations[a.owner].heroes?.some((p) => p.army === a.id) === true;

/** `into` takes in the whole of `army`, which is gone after it. Whether it may is for the caller to know. */
export function joinArmies(state: GameState, army: Army, into: Army): void {
  if (!army.surprise) delete into.surprise; // a surprise is kept only if both had it
  delete into.riverRounds;
  delete into.apart;
  takeIn(into, army.hp, army.xp);
  into.hp.hero = 0; // among troops a hero is no unit of its own
  if (!onPatrol(state, into)) delete into.patrol;
  heroFollows(state, army.owner, army.id, into.id);
  if (!into.name && army.name) into.name = army.name;
  state.armies.splice(state.armies.indexOf(army), 1);
}

/** The kind of army it can become one with, or null when it is to be left alone. */
function kindOf(a: Army): string | null {
  // on the march, fighting, at work, shelling or on watch; parted from the others on purpose; or a hero sent out alone
  if (a.path.length || a.inBattle || a.apart || a.work || a.bombard !== undefined || a.patrol || a.hp.hero > 0) return null;
  // a train would tie the others to the railway, and warships are a fleet of their own
  if (a.hp.train > 0) return 'train';
  return landUnits(a) === 0 && WARSHIPS.some((t) => a.hp[t] > 0) ? 'fleet' : 'troops';
}

/** The players' armies that stand in one place go together by themselves: the biggest takes in the others. Two heroes stay in an army each. */
export function joinStanding(state: GameState): void {
  const places = new Map<string, Army[]>();
  for (const a of state.armies) {
    if (!state.nations[a.owner]?.isHuman) continue; // the computer orders its armies about by itself
    const kind = kindOf(a);
    if (kind === null) continue;
    const key = `${a.owner}|${a.at}|${kind}`, there = places.get(key);
    if (there) there.push(a);
    else places.set(key, [a]);
  }
  for (const there of places.values()) {
    if (there.length < 2) continue;
    there.sort((a, b) => sizeOf(b) - sizeOf(a) || a.id - b.id);
    const [into, ...rest] = there;
    for (const a of rest) if (!(heroIn(state, a) && heroIn(state, into))) joinArmies(state, a, into);
  }
}
