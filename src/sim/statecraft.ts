// Statecraft: the tax a nation takes, and what it costs. Above a free rate a tax keeps morale down in the
// whole country, and so does every war. Pure and deterministic; every number is an integer.
import { MORALE_CAP } from './balance';
import { MSG } from './messages';

export interface Statecraft {
  /** percent of what the provinces yield, 0–60 */
  tax: number;
}

export const TAX_MAX = 60;
/** a tax up to this costs no morale */
export const TAX_FREE = 20;
/** every war going on lowers the highest morale by this much, all of them together by at most WAR_MORALE_MAX */
export const WAR_MORALE = 3;
export const WAR_MORALE_MAX = 15;

export const START_STATECRAFT: Statecraft = { tax: 20 };

export interface StateContext {
  /** money the provinces yield per day at a tax of 20 % */
  baseMoney: number;
  /** wars the nation is in */
  wars: number;
}

export interface Projection {
  /** money into the treasury per day */
  net: number;
  /** what the tax takes from the highest morale in every province */
  taxMorale: number;
  /** what the wars take from it */
  warMorale: number;
  /** the highest morale of an ordinary province (a hospital adds to it) */
  moraleLimit: number;
}

/** The daily effect of the current settings. Used by the rules and by the interface to preview a change. */
export function project(sc: Statecraft, ctx: StateContext): Projection {
  const taxMorale = Math.ceil((Math.max(0, sc.tax - TAX_FREE) * 3) / 2);
  const warMorale = Math.min(WAR_MORALE_MAX, ctx.wars * WAR_MORALE);
  return {
    // at a tax of 20 % the treasury gets what the provinces yield
    net: Math.floor((ctx.baseMoney * sc.tax) / 20),
    taxMorale,
    warMorale,
    moraleLimit: Math.max(0, MORALE_CAP - taxMorale - warMorale),
  };
}

export interface Policy {
  tax: number;
}

/** null when the policy is allowed, otherwise the reason */
export function checkPolicy(p: Policy): string | null {
  if (!Number.isInteger(p.tax) || p.tax < 0 || p.tax > TAX_MAX) return MSG.taxRange(TAX_MAX);
  return null;
}
