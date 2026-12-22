// Armies learn: won battles, and to a lesser degree long service in the field, give a rank and with it a little more
// strength. Experience is counted in hundredths of a won battle and stands on the army.
import { unitCount, type Army, type GameState } from './types';

/** what a won battle is worth, and a day in the field */
export const XP_WIN = 100, XP_DAY = 10;
/** experience from which each rank is held, and the percent of strength it adds */
export const RANK_XP = [200, 500, 1000] as const;
export const RANK_PERCENT = [0, 5, 10, 15] as const;
/** service alone brings an army no further than the first rank */
const XP_SERVICE_MOST = RANK_XP[0];
/** more is not remembered */
export const XP_MOST = 2000;
/** a battle counts when the enemy brought at least one unit to this many of the army's own */
const WORTHY_ODDS = 4;

/** 0 (none) to 3 */
export const rankOf = (xp: number | undefined): number => RANK_XP.filter((from) => (xp ?? 0) >= from).length;
export const rankPercent = (xp: number | undefined): number => RANK_PERCENT[rankOf(xp)];
/** won battles still needed for the next rank; null at the highest */
export function winsToNext(xp: number | undefined): number | null {
  const next = RANK_XP.find((from) => (xp ?? 0) < from);
  return next === undefined ? null : Math.ceil((next - (xp ?? 0)) / XP_WIN);
}

const learn = (army: Army, xp: number): void => {
  if (xp > 0) army.xp = Math.min(XP_MOST, xp);
  else delete army.xp;
};

/** `units` units with experience `xp` come into the army: what it knows is shared out over all of them */
export function mixIn(army: Army, units: number, xp: number | undefined): void {
  const own = unitCount(army), all = own + units;
  if (all > 0) learn(army, Math.floor(((army.xp ?? 0) * own + (xp ?? 0) * units) / all));
}

/** Once a game day: armies on the march, or standing outside their own country, gain by it. */
export function dailyService(state: GameState): void {
  for (const a of state.armies) {
    const afield = a.path.length > 0 || state.provinces[a.at].owner !== a.owner;
    if (afield && (a.xp ?? 0) < XP_SERVICE_MOST) learn(a, Math.min(XP_SERVICE_MOST, (a.xp ?? 0) + XP_DAY));
  }
}

/** A round of battle has been fought: remembers how strong the enemy was, and rewards who has no enemy left. */
export function afterRound(army: Army, enemyUnitsBefore: number, enemiesLeft: boolean): void {
  const met = Math.max(army.met ?? 0, enemyUnitsBefore);
  if (enemiesLeft) {
    army.met = met;
    return;
  }
  delete army.met;
  if (met * WORTHY_ODDS >= unitCount(army)) learn(army, (army.xp ?? 0) + XP_WIN);
}
