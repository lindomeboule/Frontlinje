// What a country lives on and what its wars cost it: the provinces' money goes to the treasury, and every war
// keeps morale down in the whole country. Pure and deterministic; every number is an integer.
import { MORALE_CAP } from './balance';

/** every war going on lowers the highest morale by this much, all of them together by at most WAR_MORALE_MAX */
export const WAR_MORALE = 3;
export const WAR_MORALE_MAX = 15;

export interface StateContext {
  /** money the provinces yield per day */
  baseMoney: number;
  /** wars the nation is in */
  wars: number;
}

export interface Projection {
  /** money into the treasury per day */
  net: number;
  /** what the wars take from the highest morale in every province */
  warMorale: number;
  /** the highest morale of an ordinary province (a hospital adds to it) */
  moraleLimit: number;
}

/** What a day brings as things stand. Used by the rules and by the interface. */
export function project(ctx: StateContext): Projection {
  const warMorale = Math.min(WAR_MORALE_MAX, ctx.wars * WAR_MORALE);
  return { net: ctx.baseMoney, warMorale, moraleLimit: MORALE_CAP - warMorale };
}
