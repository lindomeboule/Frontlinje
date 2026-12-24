// A gathering place: new troops of a province march there by themselves and join the army that stands there.
import { planMarch } from './march';
import { stepM } from './movement';
import { areAtWar, canEnter, trainMayEnter } from './relations';
import { hasTrack } from './tracks';
import { UNIT_HP } from './balance';
import { landUnits, noUnits, UNIT_TYPES, WARSHIPS, type Army, type GameState, type Province, type UnitType } from './types';
import { takeIn, type UnitXp } from './veterans';

/** Sends a newly recruited army on its way to where the troops of `p` gather. False: there is no way, and it stays. */
export function sendToRally(state: GameState, p: Province, army: Army): boolean {
  if (p.rally === undefined || p.rally === p.id || state.provinces[p.rally]?.owner !== p.owner) return false;
  const train = army.hp.train > 0;
  const plan = planMarch(
    {
      provinces: state.provinces,
      // through a country at war with it nobody goes unasked
      open: (q) => canEnter(state, p.owner, q) && !areAtWar(state, p.owner, state.provinces[q].owner) && !state.provinces[q].out && (!train || trainMayEnter(state.provinces[q], p.owner)),
      rails: train,
      hasTrack: (a, b) => hasTrack(state, a, b),
      length: (a, b, r) => stepM(state, army, a, b, r),
    },
    army,
    { to: p.rally },
  );
  if (plan === 'here' || plan === 'closed') return false;
  army.path = plan.path;
  army.routes = plan.routes;
  army.rallying = true;
  return true;
}

/** A new unit of troops or a ship comes to a province: on its way to where they gather, into the army that stands there, or as an army of its own. */
export function placeRecruit(state: GameState, p: Province, unit: UnitType, xp?: UnitXp): void {
  // warships gather in a fleet of their own, and no troops go aboard one on patrol
  const war = WARSHIPS.includes(unit);
  const fresh = (): Army => ({ id: state.nextArmyId, owner: p.owner, hp: { ...noUnits(), [unit]: UNIT_HP[unit] }, at: p.id, path: [], progressM: 0, inBattle: false, ...(xp ? { xp: { ...xp } } : {}) });
  const goes = p.rally !== undefined && !war && unit !== 'ship' ? fresh() : null;
  if (goes && sendToRally(state, p, goes)) {
    state.armies.push(goes);
    state.nextArmyId++;
    return;
  }
  const home = state.armies.find((a) => a.owner === p.owner && a.at === p.id && a.path.length === 0 && !a.inBattle && a.hp.hero === 0 && (war ? landUnits(a) === 0 : unit === 'ship' || !a.patrol));
  if (home) return takeIn(home, { [unit]: UNIT_HP[unit] }, xp); // recruits know nothing yet, but for those of a land of warriors
  state.armies.push(fresh());
  state.nextArmyId++;
}

/** Those who have come to the gathering place join the army that stands there; without one they wait as the first of it. */
export function joinAtRally(state: GameState, arrived: readonly Army[]): void {
  for (const army of arrived) {
    delete army.rallying;
    const into = state.armies.find((a) => a !== army && a.owner === army.owner && a.at === army.at && !a.path.length && !a.inBattle && a.hp.hero === 0 && !a.patrol && landUnits(a) > 0);
    if (!into || !state.armies.includes(army)) continue;
    takeIn(into, Object.fromEntries(UNIT_TYPES.map((t) => [t, army.hp[t]])), army.xp);
    state.armies.splice(state.armies.indexOf(army), 1);
  }
}
