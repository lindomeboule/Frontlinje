// What a battle would come to: the game's own rounds, fought in a small copy of the place with what the viewer can see.
// Nothing hidden is used; what the viewer does not know makes the answer 'unknown'.
import { fightRound, type Battle } from './combat';
import { RIVER_ROUNDS, UNIT_HP } from './balance';
import { landUnits, noUnits, unitCount, UNIT_TYPES, type Army, type GameState, type Province, type ProvinceId, type UnitType } from './types';
import type { ArmyView, NationView } from './view';

/** free: nobody to be seen there */
export type Odds = 'free' | 'good' | 'even' | 'poor' | 'unknown';
export interface Forecast {
  odds: Odds;
  /** units on the viewer's side, and how many of them the battle would cost; missing when it is not known or there is no battle */
  units?: number;
  lost?: number;
}

const TRIES = 8;
const ROUNDS_MOST = 500;
/** a win that leaves less than this share is no good one */
const GOOD_LEFT = 0.4;

const ME = 0, FOE = 1, OTHER = 2;

/**
 * What marching `army` to `to` would lead to: null when there is nothing to fight for there.
 * `river`: it comes over an unbridged river; `track`: by an unpaved track, as a surprise; `foes`: countries at peace it attacks without a declaration.
 */
export function forecast(view: NationView, army: ArmyView, to: ProvinceId, how: { river?: boolean; track?: boolean; foes?: readonly number[] } = {}): Forecast | null {
  const p = view.provinces[to];
  const atWar = (n: number) => view.nations[n]?.relation === 'war' || how.foes?.includes(n) === true;
  if (!p || !army.composition) return null;
  const standing = view.armies.filter((a) => a.id !== army.id && a.at === to && a.path.length === 0);
  const foes = standing.filter((a) => atWar(a.owner));
  if (!foes.length && !atWar(p.owner)) return null;
  if (!p.visible || foes.some((a) => !a.composition)) return { odds: 'unknown' };

  const make = (a: ArmyView, id: number, owner: number): Army => {
    const hp = noUnits();
    for (const t of UNIT_TYPES) hp[t] = a.composition![t as UnitType] * UNIT_HP[t];
    return { id, owner, hp, at: 0, path: [], progressM: 0, inBattle: true, ...(a.xp ? { xp: { ...a.xp } } : {}), ...(a.hero ? { hero: a.hero } : {}), ...(a.dugIn && a !== army ? { dugIn: true as const } : {}) };
  };
  const coming = make(army, 0, ME);
  if (landUnits(coming) === 0) return null; // ships fight at sea
  if (how.river) coming.riverRounds = RIVER_ROUNDS;
  if (how.track || how.foes?.includes(p.owner)) coming.surprise = true;
  const mine = [coming, ...standing.filter((a) => a.composition && (a.owner === view.me || view.nations[a.owner]?.relation === 'alliance')).map((a, i) => make(a, i + 1, ME))];
  const theirs = foes.map((a, i) => make(a, 100 + i, FOE)).filter((a) => landUnits(a) > 0);
  if (!theirs.length) return { odds: 'free' };

  const province = { ...p, id: 0, morale: p.morale ?? 0, owner: p.owner === view.me ? ME : foes.some((a) => a.owner === p.owner) ? FOE : OTHER } as Province;
  const land = (list: Army[], side: number) => list.filter((a) => a.owner === side).reduce((n, a) => n + unitCount(a), 0);
  const before = land(mine, ME);
  let wins = 0, left = 0;
  for (let t = 0; t < TRIES; t++) {
    const armies = [...mine, ...theirs].map((a) => ({ ...a, hp: { ...a.hp } }));
    const state = {
      rng: (t + 1) * 7919, tick: 0, provinces: [province], armies, events: [],
      nations: [ME, FOE, OTHER].map((id) => ({ id })), relations: ['war', 'peace', 'peace'],
    } as unknown as GameState;
    for (let r = 0; r < ROUNDS_MOST && land(state.armies, ME) > 0 && land(state.armies, FOE) > 0; r++) {
      const battle: Battle = { province: 0, inProvince: true, armies: [...state.armies] };
      fightRound(state, battle);
      for (const a of state.armies) delete a.surprise;
    }
    const mineLeft = land(state.armies, ME);
    if (mineLeft > 0 && land(state.armies, FOE) === 0) wins++;
    left += mineLeft;
  }
  const share = left / TRIES / before;
  const odds: Odds = wins <= 1 ? 'poor' : wins >= TRIES - 1 && share >= GOOD_LEFT ? 'good' : 'even';
  return { odds, units: before, lost: before - Math.round(left / TRIES) };
}
