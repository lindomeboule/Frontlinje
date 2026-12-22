// Statecraft: how a nation is run. Tax and government type, and what follows from
// them each day: stability, discontent and influence. Pure and deterministic; every stored number is an integer.
import { MSG } from './messages';

export type Government = 'monarchy' | 'constitutional' | 'republic' | 'theocracy' | 'merchant' | 'tribal';
export interface Statecraft {
  /** percent of what the provinces yield, 0–60 */
  tax: number;
  government: Government;
  /** 0–100 */
  stability: number;
  /** 0–100 */
  discontent: number;
  /** spent on diplomacy and reforms, 0–999 */
  influence: number;
  /** the day of the last reform, if any */
  lastReformDay: number | null;
}

export interface GovernmentRules {
  name: string;
  help: string;
  /** added to tax efficiency, percent */
  efficiency: number;
  /** income multiplier, percent */
  income: number;
  /** added to the discontent target */
  discontent: number;
  /** added to the stability target */
  stability: number;
  /** influence multiplier, percent */
  influence: number;
  /** added to combat strength, percent */
  combat: number;
}

export const GOVERNMENTS: Record<Government, GovernmentRules> = {
  monarchy: { name: 'Absolute monarchy', help: 'A strong crown: stable, but the people have no say.', efficiency: 0, income: 100, discontent: 0, stability: 5, influence: 100, combat: 0 },
  constitutional: { name: 'Constitutional monarchy', help: 'The crown shares power with a parliament: a happier people and more influence.', efficiency: 0, income: 100, discontent: -3, stability: 3, influence: 120, combat: 0 },
  republic: { name: 'Republic', help: 'Elected men rule: least discontent, efficient government, most influence, but a frailer peace.', efficiency: 5, income: 100, discontent: -6, stability: 0, influence: 130, combat: 0 },
  theocracy: { name: 'Theocracy', help: 'The clergy rule: very stable, but little influence abroad.', efficiency: 0, income: 100, discontent: 2, stability: 8, influence: 80, combat: 0 },
  merchant: { name: 'Merchant republic', help: 'The trading houses rule: more money in the treasury.', efficiency: 0, income: 110, discontent: -2, stability: 0, influence: 110, combat: 0 },
  tribal: { name: 'Tribal confederacy', help: 'Chieftains and clans: brave warriors, but taxes are hard to collect.', efficiency: -15, income: 100, discontent: 0, stability: 2, influence: 90, combat: 10 },
};

export const TAX_MAX = 60;
export const INFLUENCE_MAX = 999;
export const REFORM_INFLUENCE = 100;
export const REFORM_STABILITY_COST = 15;
export const REFORM_COOLDOWN_DAYS = 30;
/** above this discontent provinces may rise up: each day one chance in 500 per point above it */
export const UPRISING_DISCONTENT = 75;

export const START_STATECRAFT: Statecraft = {
  tax: 20,
  government: 'monarchy',
  stability: 60,
  discontent: 25,
  influence: 20,
  lastReformDay: null,
};

export interface StateContext {
  /** money the provinces yield per day before tax rules (the stage 2 income) */
  baseMoney: number;
  /** wars the nation is in */
  wars: number;
  /** the nation ran short of something yesterday */
  starving: boolean;
}

export interface Projection {
  /** money into the treasury per day */
  net: number;
  /** combat strength, percent */
  combat: number;
  /** tax efficiency, percent */
  efficiency: number;
  discontentTarget: number;
  stabilityTarget: number;
  /** influence gained per day */
  influence: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The daily effect of the current settings. Used by the rules and by the interface to preview a change. */
export function project(sc: Statecraft, ctx: StateContext): Projection {
  const g = GOVERNMENTS[sc.government];
  const efficiency = 100 + g.efficiency;
  // at a tax of 20 % the treasury gets what the provinces yield
  const net = Math.floor((ctx.baseMoney * sc.tax * efficiency * g.income) / 200000);
  const discontentTarget = clamp(
    Math.round(25 + (sc.tax - 20) * 1.5 + ctx.wars * 6 + (ctx.starving ? 15 : 0) + g.discontent),
    0,
    100,
  );
  const stabilityTarget = clamp(
    Math.round(70 + g.stability - sc.discontent * 0.4 - ctx.wars * 4 - (ctx.starving ? 10 : 0)),
    0,
    100,
  );
  return {
    net,
    combat: 100 + g.combat,
    efficiency,
    discontentTarget,
    stabilityTarget,
    influence: Math.max(0, Math.round(((1 + sc.stability / 50) * g.influence) / 100)),
  };
}

/** one step of at least 1 towards the target, never past it */
function towards(value: number, target: number): number {
  const d = target - value;
  if (!d) return value;
  const step = Math.max(1, Math.ceil(Math.abs(d) / 8));
  return d > 0 ? Math.min(target, value + step) : Math.max(target, value - step);
}

/** Once a day: discontent and stability drift towards their targets and influence accrues. */
export function dailyStatecraft(sc: Statecraft, ctx: StateContext): Projection {
  const p = project(sc, ctx);
  sc.discontent = towards(sc.discontent, p.discontentTarget);
  sc.stability = towards(sc.stability, p.stabilityTarget);
  sc.influence = Math.min(INFLUENCE_MAX, sc.influence + p.influence);
  return p;
}

export interface Policy {
  tax: number;
}

/** null when the policy is allowed, otherwise the reason */
export function checkPolicy(p: Policy): string | null {
  if (!Number.isInteger(p.tax) || p.tax < 0 || p.tax > TAX_MAX) return MSG.taxRange(TAX_MAX);
  return null;
}

/** null when the reform is allowed today, otherwise the reason */
export function checkReform(sc: Statecraft, government: Government, day: number): string | null {
  if (!Object.prototype.hasOwnProperty.call(GOVERNMENTS, government)) return MSG.unknownGovernment;
  if (sc.government === government) return MSG.sameGovernment;
  if (sc.lastReformDay !== null && day - sc.lastReformDay < REFORM_COOLDOWN_DAYS)
    return MSG.reformWait(REFORM_COOLDOWN_DAYS - (day - sc.lastReformDay));
  if (sc.influence < REFORM_INFLUENCE) return MSG.reformInfluence(REFORM_INFLUENCE);
  return null;
}

/** Change the government: costs influence and shakes stability. Call only after checkReform said yes. */
export function reform(sc: Statecraft, government: Government, day: number): void {
  sc.government = government;
  sc.influence -= REFORM_INFLUENCE;
  sc.stability = Math.max(0, sc.stability - REFORM_STABILITY_COST);
  sc.lastReformDay = day;
}
