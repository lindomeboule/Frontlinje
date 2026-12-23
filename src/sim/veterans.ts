// Troops learn: won battles, and to a lesser degree long service in the field, give stars and with them a little more
// strength. Experience is counted in hundredths of a won battle, for each kind of unit in an army by itself.
import { UNIT_HP } from './balance';
import { UNIT_TYPES, unitCount, type Army, type GameState, type UnitType } from './types';

/** what a won battle is worth, and a day in the field */
export const XP_WIN = 100, XP_DAY = 10;
/** experience from which each star is held, and the percent of strength it adds */
export const RANK_XP = [200, 500, 1000, 1500] as const;
export const RANK_PERCENT = [0, 5, 10, 15, 20] as const;
export const RANK_MOST = RANK_XP.length;
/** service alone brings troops no further than the first star */
const XP_SERVICE_MOST = RANK_XP[0];
/** more is not remembered */
export const XP_MOST = 2000;
/** a battle counts when the enemy brought at least one unit to this many of the army's own */
const WORTHY_ODDS = 4;

/** experience by kind of unit; a kind that has none is left out */
export type UnitXp = Partial<Record<UnitType, number>>;

/** stars, 0 to 4 */
export const rankOf = (xp: number | undefined): number => RANK_XP.filter((from) => (xp ?? 0) >= from).length;
export const rankPercent = (xp: number | undefined): number => RANK_PERCENT[rankOf(xp)];
/** won battles still needed for the next star; null at the highest */
export function winsToNext(xp: number | undefined): number | null {
  const next = RANK_XP.find((from) => (xp ?? 0) < from);
  return next === undefined ? null : Math.ceil((next - (xp ?? 0)) / XP_WIN);
}

const count = (army: Pick<Army, 'hp'>, t: UnitType): number => Math.ceil(army.hp[t] / UNIT_HP[t]);

/** gives each kind in the army the experience `of` says, and forgets the kinds that are gone */
function learn(army: Army, of: (t: UnitType, xp: number) => number): void {
  const xp: UnitXp = {};
  for (const t of UNIT_TYPES) {
    const now = count(army, t) > 0 ? Math.min(XP_MOST, of(t, army.xp?.[t] ?? 0)) : 0;
    if (now > 0) xp[t] = now;
  }
  if (Object.keys(xp).length) army.xp = xp;
  else delete army.xp;
}

/** Units come into the army, with what they know: it is shared out over all of their own kind. Recruits know nothing. */
export function takeIn(army: Army, hp: Partial<Record<UnitType, number>>, xp: UnitXp = {}): void {
  const before = Object.fromEntries(UNIT_TYPES.map((t) => [t, count(army, t)])) as Record<UnitType, number>;
  for (const t of UNIT_TYPES) army.hp[t] += hp[t] ?? 0;
  learn(army, (t, own) => {
    const came = Math.ceil((hp[t] ?? 0) / UNIT_HP[t]);
    return came ? Math.floor((own * before[t] + (xp[t] ?? 0) * came) / (before[t] + came)) : own;
  });
}

/** Once a game day: armies on the march, or standing outside their own country, gain by it. */
export function dailyService(state: GameState): void {
  for (const a of state.armies) {
    const afield = a.path.length > 0 || state.provinces[a.at].owner !== a.owner;
    if (afield) learn(a, (_, xp) => (xp < XP_SERVICE_MOST ? Math.min(XP_SERVICE_MOST, xp + XP_DAY) : xp));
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
  const won = met * WORTHY_ODDS >= unitCount(army);
  learn(army, (_, xp) => (won ? xp + XP_WIN : xp));
}
