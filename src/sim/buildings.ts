// Buildings and their four levels: what a level costs, how long it takes and what it gives.
import { PORT_BUILD_PERCENT } from './places';
import { HERO_PERCENT, PLANES, BUILDING_COST, BUILDING_STEPS, DRONE_COST, DRONE_LEVEL, DRONE_STEPS, FIELDWORKS_DEFENSE, MORALE_CAP, UNIT_COST, UNIT_LEVEL, UNIT_NEEDS, UNIT_STEPS, STEPS_PER_DAY } from './balance';
import { STOCK_KEYS, type Building, type GameState, type PlaneType, type UnitType, type Province, type Recruit, type Stock } from './types';

export const MAX_LEVEL = 4;

/** the buildings of a province, as the rules and the view both carry them */
export type Built = Pick<Province, 'buildings' | 'levels' | 'rich' | 'hero' | 'place'> & Partial<Pick<Province, 'id'>>;

/** each by level 1–4 */
type ByLevel = readonly [number, number, number, number];
/** percent of the price and of the time of the first level */
export const LEVEL_COST_PERCENT: ByLevel = [100, 150, 200, 300];
export const LEVEL_TIME_PERCENT: ByLevel = [100, 125, 150, 175];
/** percent more of the province's own good */
export const FACTORY_PERCENT: ByLevel = [50, 60, 70, 80];
export const WORKS_PERCENT: ByLevel = [25, 50, 75, 100];
/** percent more money */
export const TRADE_PERCENT: ByLevel = [50, 100, 150, 200];
/** percent less damage taken by the owner */
export const FORTRESS_PERCENT: ByLevel = [40, 47, 54, 60];
/** percent of the usual pace for armies that leave by rail */
export const RAILWAY_PERCENT: ByLevel = [200, 225, 250, 275];
/** percent of the usual time it takes to recruit what the building trains */
export const RECRUIT_PERCENT: ByLevel = [100, 85, 70, 55];
/** how high morale rises by itself */
export const HOSPITAL_MORALE: ByLevel = [85, 90, 95, 100];

/** 0 when it is not there, otherwise 1–4 */
export const levelOf = (p: Built, b: Building): number => (p.buildings.includes(b) ? p.levels?.[b] ?? 1 : 0);
/** what the level of a building gives, or `none` without it */
const given = (p: Built, b: Building, table: ByLevel, none = 0): number => {
  const level = levelOf(p, b);
  return level ? table[level - 1] : none;
};

/** Sets a level; 1 is left unwritten, so a province without upgrades looks as it always has. */
export function setLevel(p: Built, b: Building, level: number): void {
  const levels = { ...p.levels };
  if (level > 1) levels[b] = level;
  else delete levels[b];
  if (Object.keys(levels).length) p.levels = levels;
  else delete p.levels;
}

export function buildCost(b: Building, level: number): Partial<Stock> {
  const base = BUILDING_COST[b], out: Partial<Stock> = {};
  for (const k of STOCK_KEYS) if (base[k]) out[k] = Math.ceil((base[k]! * LEVEL_COST_PERCENT[level - 1]) / 100);
  return out;
}
export const buildSteps = (b: Building, level: number): number => Math.ceil((BUILDING_STEPS[b] * LEVEL_TIME_PERCENT[level - 1]) / 100);
/** the day a level opens in this game when it has not yet; null when it is open */
export function opensOn(g: Pick<GameState, 'tick' | 'rules'>, level: number): number | null {
  const day = level > 1 ? g.rules.levelDays?.[level - 2] : undefined;
  return day !== undefined && g.tick < (day - 1) * STEPS_PER_DAY ? day : null;
}
/** the time the work now under way, or the next on this building, takes from the start */
export const workSteps = (p: Built, b: Building, level = Math.min(MAX_LEVEL, levelOf(p, b) + 1), faster = 0): number =>
  Math.ceil((buildSteps(b, level) * (p.hero === 'okoye' ? HERO_PERCENT.okoye : 100) * (100 - faster)) / 10000);

export const recruitSteps = (p: Built, u: Recruit): number =>
  Math.ceil(((u === 'drone' ? DRONE_STEPS : u in PLANES ? PLANES[u as PlaneType].steps : UNIT_STEPS[u as UnitType]) * given(p, neededFor(u).building, RECRUIT_PERCENT, 100) * (p.hero === 'ruiz' ? HERO_PERCENT.ruiz : 100) * (p.place === 'port' && neededFor(u).building === 'harbour' ? PORT_BUILD_PERCENT : 100)) / 1000000);
/** the building, and its level, that a unit or a drone needs */
export function neededFor(u: Recruit): { building: Building; level: number } {
  if (u in PLANES) return { building: 'airfield', level: PLANES[u as PlaneType].level };
  return u === 'drone' ? { building: 'factory', level: DRONE_LEVEL } : { building: UNIT_NEEDS[u as UnitType], level: UNIT_LEVEL[u as UnitType] ?? 1 };
}
export const canRecruit = (p: Built, u: Recruit): boolean => u !== 'hero' && levelOf(p, neededFor(u).building) >= neededFor(u).level;
export const recruitCost = (u: Recruit): Partial<Stock> => (u === 'drone' ? DRONE_COST : u in PLANES ? PLANES[u as PlaneType].cost : UNIT_COST[u as UnitType]);

/** percent more goods in the whole country for each level of a factory anywhere in it, and the most of it */
export const FACTORY_COUNTRY_PERCENT = 2, FACTORY_COUNTRY_MOST = 20;
/** what the factories give each country */
export function countryBonuses(provinces: readonly (Built & Pick<Province, 'owner'>)[], nations: number): number[] {
  const out = new Array<number>(nations).fill(0);
  for (const p of provinces) if (p.owner >= 0) out[p.owner] += levelOf(p, 'factory') * FACTORY_COUNTRY_PERCENT;
  return out.map((v) => Math.min(FACTORY_COUNTRY_MOST, v));
}
/** percent more goods and money for every level of every building: a province that is built up gives more than one that is not, whatever stands there */
export const DEVELOPED_PERCENT = 8;
export const developed = (p: Built): number => p.buildings.reduce((n, b) => n + levelOf(p, b), 0) * DEVELOPED_PERCENT;

export const goodsPercent = (p: Built): number => developed(p) + given(p, 'factory', FACTORY_PERCENT) + given(p, 'works', WORKS_PERCENT);
export const moneyPercent = (p: Built): number => developed(p) + given(p, 'trade', TRADE_PERCENT);
/** a fortress and field works do not add up: the larger cut applies */
export const defensePercent = (p: Built & Pick<Province, 'fieldworks'>): number => Math.max(given(p, 'fortress', FORTRESS_PERCENT), p.fieldworks ? FIELDWORKS_DEFENSE : 0);
export const railPercent = (p: Built): number => given(p, 'railway', RAILWAY_PERCENT, 100);
export const moraleCap = (p: Built): number => given(p, 'hospital', HOSPITAL_MORALE, MORALE_CAP);
