// The levy: every province starts with a garrison and raises one infantry a day by itself, each at a time of its own.
// Infantry costs nothing to keep in such a game: a country could not feed what it is given.
import { STEPS_PER_DAY, UNIT_HP } from './balance';
import { placeRecruit } from './rally';
import { areAtWar } from './relations';
import { UNIT_TYPES, type Army, type GameState, type ProvinceId } from './types';

/** the step of the day a province raises its infantry: spread over the day, and another one every day. The same for everyone who works it out. */
export function levyStep(seed: number, province: ProvinceId, day: number): number {
  let h = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(province + 1, 0xc2b2ae35) ^ Math.imul(day + 1, 0x27d4eb2f)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) % STEPS_PER_DAY;
}

export function raiseLevy(state: GameState): void {
  if (!state.rules.levy) return;
  const day = Math.floor(state.tick / STEPS_PER_DAY), now = state.tick % STEPS_PER_DAY;
  for (const p of state.provinces) {
    if (p.out || !state.nations[p.owner]?.alive || levyStep(state.seed, p.id, day) !== now) continue;
    // nobody comes while an enemy stands there
    if (state.armies.some((a) => a.at === p.id && a.path.length === 0 && areAtWar(state, a.owner, p.owner))) continue;
    // the computers' come to the capital when nobody is at home: a thousand armies of one would wander about the map
    const nation = state.nations[p.owner], home = nation.isHuman || state.armies.some((a) => a.owner === p.owner && a.at === p.id && a.path.length === 0) ? p : state.provinces[nation.capital];
    placeRecruit(state, home.owner === p.owner ? home : p, 'infantry');
  }
}

/** Units that count for points and missions: with a levy four infantry count as one, for they come by themselves. */
export function countedUnits(state: Pick<GameState, 'rules'>, army: Pick<Army, 'hp'>): number {
  let units = 0;
  for (const t of UNIT_TYPES) units += Math.ceil(army.hp[t] / UNIT_HP[t]) / (state.rules.levy && t === 'infantry' ? LEVY_COUNTS : 1);
  return units;
}
const LEVY_COUNTS = 4;
