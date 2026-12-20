// Statecraft: how a nation is run. Tax, spending, the budget split, government type, and what follows from
// them each day: stability, discontent and influence. Pure and deterministic; every stored number is an integer.

export type Government = 'monarchy' | 'constitutional' | 'republic' | 'theocracy' | 'merchant' | 'tribal';
export type BudgetArea = 'military' | 'administration' | 'infrastructure' | 'welfare';
export const BUDGET_AREAS: readonly BudgetArea[] = ['military', 'administration', 'infrastructure', 'welfare'];

/** shares of the state's spending, whole percent, summing to 100 */
export type Budget = Record<BudgetArea, number>;

export interface Statecraft {
  /** percent of what the provinces yield, 0–60 */
  tax: number;
  /** how much of the tax money the state spends, 50–150 % (100 = half the income) */
  spending: number;
  budget: Budget;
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
  monarchy: { name: 'Envälde', help: 'En stark krona: stabilt, men folket har inget att säga till om.', efficiency: 0, income: 100, discontent: 0, stability: 5, influence: 100, combat: 0 },
  constitutional: { name: 'Konstitutionell monarki', help: 'Kronan delar makten med en riksdag: nöjdare folk och mer inflytande.', efficiency: 0, income: 100, discontent: -3, stability: 3, influence: 120, combat: 0 },
  republic: { name: 'Republik', help: 'Folkvalda styr: lägst missnöje, effektiv förvaltning, mest inflytande, men skörare stabilitet.', efficiency: 5, income: 100, discontent: -6, stability: 0, influence: 130, combat: 0 },
  theocracy: { name: 'Teokrati', help: 'Prästerna styr: mycket stabilt, men lite inflytande utomlands.', efficiency: 0, income: 100, discontent: 2, stability: 8, influence: 80, combat: 0 },
  merchant: { name: 'Köpmansrepublik', help: 'Handelshusen styr: mer pengar i kassan.', efficiency: 0, income: 110, discontent: -2, stability: 0, influence: 110, combat: 0 },
  tribal: { name: 'Stamförbund', help: 'Hövdingar och klaner: tappra krigare, men skatten är svår att driva in.', efficiency: -15, income: 100, discontent: 0, stability: 2, influence: 90, combat: 10 },
};

export const TAX_MAX = 60;
export const SPENDING_MIN = 50;
export const SPENDING_MAX = 150;
export const INFLUENCE_MAX = 999;
export const REFORM_INFLUENCE = 100;
export const REFORM_STABILITY_COST = 15;
export const REFORM_COOLDOWN_DAYS = 30;
/** above this discontent provinces may rise up: each day one chance in 500 per point above it */
export const UPRISING_DISCONTENT = 75;

export const START_STATECRAFT: Statecraft = {
  tax: 20,
  spending: 100,
  budget: { military: 25, administration: 25, infrastructure: 25, welfare: 25 },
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
  /** the nation ran out of food yesterday */
  starving: boolean;
}

export interface Projection {
  /** tax income per day */
  income: number;
  /** what the state spends of it per day */
  expenses: number;
  /** money into the treasury per day */
  net: number;
  /** production of resources, percent */
  production: number;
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

/** what a budget area gets compared with the start settings: 1 = as at the start */
function intensity(sc: Statecraft, area: BudgetArea): number {
  return (sc.spending / 100) * (sc.budget[area] / 25);
}

/** The daily effect of the current settings. Used by the rules and by the interface to preview a change. */
export function project(sc: Statecraft, ctx: StateContext): Projection {
  const g = GOVERNMENTS[sc.government];
  const mil = intensity(sc, 'military'), adm = intensity(sc, 'administration');
  const inf = intensity(sc, 'infrastructure'), wel = intensity(sc, 'welfare');
  const efficiency = clamp(100 + Math.round((adm - 1) * 20) + g.efficiency, 70, 140);
  const income = Math.floor((((ctx.baseMoney * sc.tax) / 10) * efficiency * g.income) / 10000);
  const expenses = Math.floor((income * sc.spending) / 200);
  const discontentTarget = clamp(
    Math.round(25 + (sc.tax - 20) * 1.5 - (wel - 1) * 12 + (mil - 1) * 2 + ctx.wars * 6 + (ctx.starving ? 15 : 0) + g.discontent),
    0,
    100,
  );
  const stabilityTarget = clamp(
    Math.round(70 + g.stability + (adm - 1) * 12 - sc.discontent * 0.4 - ctx.wars * 4 - (ctx.starving ? 10 : 0)),
    0,
    100,
  );
  return {
    income,
    expenses,
    net: income - expenses,
    production: clamp(100 + Math.round((inf - 1) * 15), 80, 133),
    combat: clamp(100 + Math.round((mil - 1) * 10) + g.combat, 80, 133),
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

/** Set one area's share; the others are rescaled so the whole is still 100 (largest remainders get the leftovers). */
export function setBudgetShare(budget: Budget, area: BudgetArea, value: number): Budget {
  const v = clamp(Math.round(value), 0, 100);
  const others = BUDGET_AREAS.filter((a) => a !== area);
  const rest = 100 - v;
  const sum = others.reduce((s, a) => s + budget[a], 0);
  const raw = others.map((a) => (sum ? (budget[a] * rest) / sum : rest / others.length));
  const out = { ...budget, [area]: v } as Budget;
  const floors = raw.map(Math.floor);
  let left = rest - floors.reduce((s, x) => s + x, 0);
  const order = raw.map((r, i) => ({ i, frac: r - floors[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i]++;
    left--;
  }
  others.forEach((a, i) => (out[a] = floors[i]));
  return out;
}

export interface Policy {
  tax: number;
  spending: number;
  budget: Budget;
}

/** null when the policy is allowed, otherwise the reason in Swedish */
export function checkPolicy(p: Policy): string | null {
  if (!Number.isInteger(p.tax) || p.tax < 0 || p.tax > TAX_MAX) return `Skatten måste vara ett heltal mellan 0 och ${TAX_MAX} %.`;
  if (!Number.isInteger(p.spending) || p.spending < SPENDING_MIN || p.spending > SPENDING_MAX)
    return `Utgiftsnivån måste vara ett heltal mellan ${SPENDING_MIN} och ${SPENDING_MAX} %.`;
  const b = p.budget as Record<string, unknown> | null;
  if (!b || typeof b !== 'object' || Object.keys(b).length !== BUDGET_AREAS.length) return 'Budgeten måste ha fyra poster som tillsammans blir 100 %.';
  let sum = 0;
  for (const a of BUDGET_AREAS) {
    const v = b[a];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return 'Budgeten måste ha fyra poster som tillsammans blir 100 %.';
    sum += v;
  }
  return sum === 100 ? null : 'Budgeten måste ha fyra poster som tillsammans blir 100 %.';
}

/** null when the reform is allowed today, otherwise the reason in Swedish */
export function checkReform(sc: Statecraft, government: Government, day: number): string | null {
  if (!Object.prototype.hasOwnProperty.call(GOVERNMENTS, government)) return 'Okänt styrelseskick.';
  if (sc.government === government) return 'Landet har redan det styrelseskicket.';
  if (sc.lastReformDay !== null && day - sc.lastReformDay < REFORM_COOLDOWN_DAYS)
    return `En ny reform kan göras om ${REFORM_COOLDOWN_DAYS - (day - sc.lastReformDay)} dagar.`;
  if (sc.influence < REFORM_INFLUENCE) return `Du har för lite inflytande (reformen kostar ${REFORM_INFLUENCE}).`;
  return null;
}

/** Change the government: costs influence and shakes stability. Call only after checkReform said yes. */
export function reform(sc: Statecraft, government: Government, day: number): void {
  sc.government = government;
  sc.influence -= REFORM_INFLUENCE;
  sc.stability = Math.max(0, sc.stability - REFORM_STABILITY_COST);
  sc.lastReformDay = day;
}
